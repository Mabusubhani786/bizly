-- Bizly cluster post-install configuration.
-- Run from backend/ with npm run db:post-install.
-- The runner installs the parent schema, creates the plan, then provisions each
-- vendor's database, default site, and invited accounts using the Drizzle migrations.
-- Super Admin credentials and the vendor password encryption key come from the environment.

WITH starter_plan (code, name, staff_limit, location_limit) AS (
  VALUES ('starter', 'Starter', 5, 1)
),
vendor_defaults AS (
  SELECT jsonb_build_object(
    'country', 'IN',
    'timezone', 'Asia/Kolkata',
    'currency_code', 'INR',
    'currency_exponent', 2
  ) AS organization_details
),
vendor_fixtures (organization_code, business_name, owner_email, owner_phone, previous_owner_name) AS (
  VALUES
    ('saravanaa_bhavan', 'Saravanaa Bhavan', 'saravanaa.bhavan@example.test', '+919876543211', 'Restaurant Test Owner'),
    ('kailash_parbat', 'Kailash Parbat', 'kailash.parbat@example.test', '+919876543212', 'Chaat Shop Test Owner'),
    ('reliance_smart_bazaar', 'Reliance SMART Bazaar', 'reliance.smart.bazaar@example.test', '+919876543213', 'General Store Test Owner')
),
vendor_seeds AS (
  SELECT
    fixture.organization_code,
    fixture.business_name,
    defaults.organization_details,
    jsonb_build_object(
      'email', fixture.owner_email,
      'name', fixture.business_name,
      'phone', fixture.owner_phone
    ) AS owner,
    jsonb_build_object(
      'email', 'staff.' || fixture.owner_email,
      'name', fixture.business_name || ' Staff'
    ) AS "seedStaff",
    fixture.previous_owner_name AS "previousSeedOwnerName"
  FROM vendor_fixtures AS fixture
  CROSS JOIN vendor_defaults AS defaults
)
SELECT
  (SELECT to_jsonb(plan) FROM starter_plan AS plan) AS plan,
  (SELECT jsonb_agg(seed ORDER BY seed.organization_code) FROM vendor_seeds AS seed) AS vendors;
