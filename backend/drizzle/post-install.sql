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
vendor_fixtures (business_name, business_description, owner_email, owner_phone) AS (
  VALUES
    ('Roastery Coffee House', 'A café serving specialty coffee, baked goods, and light meals.', 'roastery.coffee.house@example.test', '+919876543211'),
    ('Chutneys', 'A restaurant serving South Indian breakfasts, meals, and a variety of house chutneys.', 'chutneys@example.test', '+919876543212'),
    ('MSR Supermarket', 'A grocery store stocked with fresh produce, pantry staples, and everyday household essentials.', 'msr.supermarket@example.test', '+919876543213')
),
vendor_seeds AS (
  SELECT
    fixture.business_name,
    defaults.organization_details || jsonb_build_object('business_description', fixture.business_description) AS organization_details,
    jsonb_build_object(
      'email', fixture.owner_email,
      'name', fixture.business_name,
      'phone', fixture.owner_phone
    ) AS owner,
    jsonb_build_object(
      'email', 'staff.' || fixture.owner_email,
      'name', fixture.business_name || ' Staff'
    ) AS "seedStaff"
  FROM vendor_fixtures AS fixture
  CROSS JOIN vendor_defaults AS defaults
)
SELECT
  (SELECT to_jsonb(plan) FROM starter_plan AS plan) AS plan,
  (SELECT jsonb_agg(seed ORDER BY seed.business_name) FROM vendor_seeds AS seed) AS vendors;
