-- Runs in an existing transaction after the Drizzle migrations. The caller
-- supplies the ordered Drizzle column names for the tables in this database.
DO $$
DECLARE
  layout jsonb := current_setting('bizly.column_layout')::jsonb;
  entry record;
  targets text;
  current_columns text[];
  requested_columns text[];
  table_definition text;
  copy_columns text;
  source_count bigint;
  copied_count bigint;
  qualified_table text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_each(layout) item
    WHERE ARRAY(SELECT jsonb_array_elements_text(item.value)) IS DISTINCT FROM
      ARRAY(SELECT a.attname::text FROM pg_attribute a
        WHERE a.attrelid = to_regclass(format('public.%I', item.key))
          AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum)
  ) THEN
    RETURN;
  END IF;

  SELECT string_agg(format('public.%I', key), ', ' ORDER BY key)
    INTO targets FROM jsonb_each(layout);
  EXECUTE 'LOCK TABLE ' || targets || ' IN ACCESS EXCLUSIVE MODE';

  CREATE TEMP TABLE bizly_reorder_table (
    name text PRIMARY KEY,
    relation oid NOT NULL,
    old_name text NOT NULL,
    owner oid NOT NULL
  ) ON COMMIT DROP;

  CREATE TEMP TABLE bizly_reorder_command (
    phase integer NOT NULL,
    command text NOT NULL
  ) ON COMMIT DROP;

  FOR entry IN SELECT key, value FROM jsonb_each(layout) ORDER BY key LOOP
    qualified_table := format('public.%I', entry.key);
    SELECT array_agg(a.attname::text ORDER BY a.attnum) INTO current_columns
    FROM pg_attribute a
    WHERE a.attrelid = qualified_table::regclass AND a.attnum > 0 AND NOT a.attisdropped;
    SELECT ARRAY(SELECT jsonb_array_elements_text(entry.value)) INTO requested_columns;
    IF current_columns = requested_columns THEN CONTINUE; END IF;
    IF NOT (current_columns @> requested_columns AND current_columns <@ requested_columns) THEN
      RAISE EXCEPTION 'Column layout differs from the Drizzle schema for %', qualified_table;
    END IF;

    INSERT INTO pg_temp.bizly_reorder_table
    SELECT entry.key, c.oid, 'bizly_reorder_' || c.oid, c.relowner
    FROM pg_class c
    WHERE c.oid = qualified_table::regclass
      AND c.relkind = 'r' AND c.relpersistence = 'p' AND NOT c.relispartition
      AND c.relowner = (current_user::regrole)::oid
      AND c.relam = (SELECT oid FROM pg_am WHERE amname = 'heap')
      AND c.reltablespace = 0 AND c.reloptions IS NULL AND c.relreplident = 'd'
      AND NOT EXISTS (SELECT 1 FROM pg_inherits WHERE inhrelid = c.oid OR inhparent = c.oid)
      AND NOT EXISTS (SELECT 1 FROM pg_publication_rel WHERE prrelid = c.oid)
      AND NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = c.oid AND attidentity <> '');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cannot safely reorder % with its current ownership, storage or replication settings', qualified_table;
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_temp.bizly_reorder_table) THEN RETURN; END IF;

  -- Save every foreign key affected by a table swap. Connections outside
  -- the managed application schema need an explicit migration of their own.
  IF EXISTS (
    SELECT 1 FROM pg_constraint con JOIN pg_class source ON source.oid = con.conrelid
    WHERE con.contype = 'f'
      AND con.confrelid IN (SELECT relation FROM pg_temp.bizly_reorder_table)
      AND (source.relnamespace <> 'public'::regnamespace OR NOT (layout ? source.relname))
  ) THEN
    RAISE EXCEPTION 'An unmanaged table references a Bizly table. Resolve that dependency before reordering.';
  END IF;

  INSERT INTO pg_temp.bizly_reorder_command
  SELECT 10, format('ALTER TABLE %s DROP CONSTRAINT %I', conrelid::regclass, conname)
  FROM pg_constraint WHERE contype = 'f' AND
    (conrelid IN (SELECT relation FROM pg_temp.bizly_reorder_table)
      OR confrelid IN (SELECT relation FROM pg_temp.bizly_reorder_table))
  UNION ALL
  SELECT 60, format('ALTER TABLE %s ADD CONSTRAINT %I %s', conrelid::regclass, conname, pg_get_constraintdef(oid))
  FROM pg_constraint WHERE contype = 'f' AND
    (conrelid IN (SELECT relation FROM pg_temp.bizly_reorder_table)
      OR confrelid IN (SELECT relation FROM pg_temp.bizly_reorder_table));

  -- Serial sequences stay in place. Keep their current values and reattach
  -- ownership to the copied tables instead of recreating or resetting them.
  INSERT INTO pg_temp.bizly_reorder_command
  SELECT 10, format('ALTER SEQUENCE %s OWNED BY NONE', dep.objid::regclass)
  FROM pg_depend dep JOIN pg_class seq ON seq.oid = dep.objid AND seq.relkind = 'S'
  JOIN pg_temp.bizly_reorder_table t ON t.relation = dep.refobjid
  WHERE dep.classid = 'pg_class'::regclass AND dep.refclassid = 'pg_class'::regclass AND dep.deptype = 'a'
  UNION ALL
  SELECT 40, format('ALTER SEQUENCE %s OWNED BY public.%I.%I', dep.objid::regclass, t.name, col.attname)
  FROM pg_depend dep JOIN pg_class seq ON seq.oid = dep.objid AND seq.relkind = 'S'
  JOIN pg_temp.bizly_reorder_table t ON t.relation = dep.refobjid
  JOIN pg_attribute col ON col.attrelid = t.relation AND col.attnum = dep.refobjsubid
  WHERE dep.classid = 'pg_class'::regclass AND dep.refclassid = 'pg_class'::regclass AND dep.deptype = 'a';

  INSERT INTO pg_temp.bizly_reorder_command
  SELECT 50, format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', t.name, con.conname, pg_get_constraintdef(con.oid))
  FROM pg_temp.bizly_reorder_table t JOIN pg_constraint con ON con.conrelid = t.relation
  WHERE con.contype NOT IN ('f', 'n') -- Column NOT NULL is restored by CREATE TABLE.
  UNION ALL
  SELECT 55, pg_get_indexdef(i.indexrelid)
  FROM pg_temp.bizly_reorder_table t JOIN pg_index i ON i.indrelid = t.relation
  WHERE NOT EXISTS (SELECT 1 FROM pg_constraint con
    WHERE con.conrelid = t.relation AND con.conindid = i.indexrelid AND con.contype IN ('p', 'u', 'x'))
  UNION ALL
  SELECT 70, pg_get_triggerdef(tr.oid)
  FROM pg_temp.bizly_reorder_table t JOIN pg_trigger tr ON tr.tgrelid = t.relation
  WHERE NOT tr.tgisinternal
  UNION ALL
  SELECT 71, format('ALTER TABLE public.%I %s TRIGGER %I', t.name,
    CASE tr.tgenabled WHEN 'D' THEN 'DISABLE' WHEN 'R' THEN 'ENABLE REPLICA' ELSE 'ENABLE ALWAYS' END, tr.tgname)
  FROM pg_temp.bizly_reorder_table t JOIN pg_trigger tr ON tr.tgrelid = t.relation
  WHERE NOT tr.tgisinternal AND tr.tgenabled <> 'O'
  UNION ALL
  SELECT 80, format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.name)
  FROM pg_temp.bizly_reorder_table t JOIN pg_class c ON c.oid = t.relation WHERE c.relrowsecurity
  UNION ALL
  SELECT 81, format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t.name)
  FROM pg_temp.bizly_reorder_table t JOIN pg_class c ON c.oid = t.relation WHERE c.relforcerowsecurity
  UNION ALL
  SELECT 90, format('COMMENT ON TABLE public.%I IS %L', t.name, obj_description(t.relation, 'pg_class'))
  FROM pg_temp.bizly_reorder_table t WHERE obj_description(t.relation, 'pg_class') IS NOT NULL
  UNION ALL
  SELECT 91, format('COMMENT ON COLUMN public.%I.%I IS %L', t.name, a.attname, col_description(t.relation, a.attnum))
  FROM pg_temp.bizly_reorder_table t JOIN pg_attribute a ON a.attrelid = t.relation
  WHERE a.attnum > 0 AND NOT a.attisdropped AND col_description(t.relation, a.attnum) IS NOT NULL;

  INSERT INTO pg_temp.bizly_reorder_command
  SELECT 75, format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s%s%s', p.polname, t.name,
    CASE WHEN p.polpermissive THEN 'PERMISSIVE' ELSE 'RESTRICTIVE' END,
    CASE p.polcmd WHEN '*' THEN 'ALL' WHEN 'r' THEN 'SELECT' WHEN 'a' THEN 'INSERT'
      WHEN 'w' THEN 'UPDATE' WHEN 'd' THEN 'DELETE' END,
    (SELECT string_agg(CASE WHEN role_id = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(role_id)) END, ', ')
      FROM unnest(p.polroles) AS role_id),
    CASE WHEN p.polqual IS NULL THEN '' ELSE format(' USING (%s)', pg_get_expr(p.polqual, p.polrelid)) END,
    CASE WHEN p.polwithcheck IS NULL THEN '' ELSE format(' WITH CHECK (%s)', pg_get_expr(p.polwithcheck, p.polrelid)) END)
  FROM pg_temp.bizly_reorder_table t JOIN pg_policy p ON p.polrelid = t.relation;

  IF EXISTS (
    SELECT 1 FROM pg_temp.bizly_reorder_table t JOIN pg_class c ON c.oid = t.relation
      CROSS JOIN LATERAL aclexplode(c.relacl) acl WHERE acl.grantor <> t.owner
    UNION ALL
    SELECT 1 FROM pg_temp.bizly_reorder_table t JOIN pg_attribute a ON a.attrelid = t.relation
      CROSS JOIN LATERAL aclexplode(a.attacl) acl WHERE acl.grantor <> t.owner
  ) THEN
    RAISE EXCEPTION 'Delegated grants require a separate migration before reordering Bizly tables.';
  END IF;

  INSERT INTO pg_temp.bizly_reorder_command
  SELECT 95, format('GRANT %s ON TABLE public.%I TO %s%s', acl.privilege_type, t.name,
    CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(acl.grantee)) END,
    CASE WHEN acl.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END)
  FROM pg_temp.bizly_reorder_table t JOIN pg_class c ON c.oid = t.relation
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
  UNION ALL
  SELECT 96, format('GRANT %s (%I) ON TABLE public.%I TO %s%s', acl.privilege_type, a.attname, t.name,
    CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(acl.grantee)) END,
    CASE WHEN acl.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END)
  FROM pg_temp.bizly_reorder_table t JOIN pg_attribute a ON a.attrelid = t.relation
    CROSS JOIN LATERAL aclexplode(a.attacl) acl
  WHERE a.attnum > 0 AND NOT a.attisdropped;

  FOR entry IN SELECT command FROM pg_temp.bizly_reorder_command WHERE phase = 10 ORDER BY command LOOP
    EXECUTE entry.command;
  END LOOP;

  FOR entry IN SELECT * FROM pg_temp.bizly_reorder_table ORDER BY name LOOP
    SELECT string_agg(
      format('%I %s%s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
        CASE WHEN a.attcollation <> 0 AND a.attcollation <> typ.typcollation
          THEN format(' COLLATE %s', a.attcollation::regcollation) ELSE '' END,
        CASE WHEN a.attgenerated <> '' THEN format(' GENERATED ALWAYS AS (%s) STORED', pg_get_expr(d.adbin, d.adrelid))
          WHEN d.adbin IS NOT NULL THEN ' DEFAULT ' || pg_get_expr(d.adbin, d.adrelid) ELSE '' END,
        CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END),
      ', ' ORDER BY position.ordinal),
      string_agg(quote_ident(a.attname), ', ' ORDER BY position.ordinal) FILTER (WHERE a.attgenerated = '')
    INTO table_definition, copy_columns
    FROM jsonb_array_elements_text(layout -> entry.name) WITH ORDINALITY AS position(name, ordinal)
    JOIN pg_attribute a ON a.attrelid = entry.relation AND a.attname = position.name
      AND a.attnum > 0 AND NOT a.attisdropped
    JOIN pg_type typ ON typ.oid = a.atttypid
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum;

    EXECUTE format('ALTER TABLE public.%I RENAME TO %I', entry.name, entry.old_name);
    EXECUTE format('CREATE TABLE public.%I (%s)', entry.name, table_definition);
    EXECUTE format('SELECT count(*) FROM public.%I', entry.old_name) INTO source_count;
    EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM public.%I',
      entry.name, copy_columns, copy_columns, entry.old_name);
    GET DIAGNOSTICS copied_count = ROW_COUNT;
    IF copied_count <> source_count THEN
      RAISE EXCEPTION 'Row count changed while rebuilding %', entry.name;
    END IF;
  END LOOP;

  SELECT string_agg(format('public.%I', old_name), ', ' ORDER BY name)
    INTO targets FROM pg_temp.bizly_reorder_table;
  -- RESTRICT makes unexpected external dependencies roll back the whole swap.
  EXECUTE 'DROP TABLE ' || targets || ' RESTRICT';

  FOR entry IN SELECT command FROM pg_temp.bizly_reorder_command WHERE phase BETWEEN 40 AND 91 ORDER BY phase, command LOOP
    EXECUTE entry.command;
  END LOOP;

  -- Remove any default grants applied at CREATE TABLE before restoring the
  -- exact grants captured from the old tables.
  FOR entry IN
    SELECT DISTINCT t.name, acl.grantee
    FROM pg_temp.bizly_reorder_table t JOIN pg_class c
      ON c.oid = format('public.%I', t.name)::regclass
    CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %s', entry.name,
      CASE WHEN entry.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(entry.grantee)) END);
  END LOOP;

  FOR entry IN SELECT command FROM pg_temp.bizly_reorder_command WHERE phase >= 95 ORDER BY phase, command LOOP
    EXECUTE entry.command;
  END LOOP;
END $$;
