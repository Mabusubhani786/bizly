import { sql, type SQL } from "drizzle-orm";
import { orders } from "../../drizzle/schema.ts";
import type { TradingTransaction } from "./workflow-connections.ts";

type Timeline = {
  bucket: string;
  currency_code: string;
  currency_exponent: number;
  orders: number;
  prior_orders: number;
  paid: string;
  prior_paid: string;
};
type Heat = { day: number; hour: number; count: number };
type Ranking = { label: string; value: number };
type MoneyRanking = { label: string; value: string; currency_code: string; currency_exponent: number };

export async function analyticsCharts(db: TradingTransaction, options: {
  start: SQL; today: SQL; scope: SQL | undefined; zone: string; hourly: boolean;
  currencyCode: string; currencyExponent: number;
}) {
  const { start, today, scope, zone, hourly, currencyCode, currencyExponent } = options;
  // Align equal calendar ranges in the vendor's timezone, including across DST changes.
  const span = sql`(${today} - (${start})::date + 1) * interval '1 day'`;
  const currentStart = sql`(${start})::timestamp`;
  const localDate = sql`(${orders.confirmed_at} at time zone ${zone})`;
  const step = hourly ? sql`interval '4 hours'` : sql`interval '1 day'`;
  const reportOrders = sql`
    select ${localDate} as local_at, ${orders.currency_code} as currency_code, ${orders.currency_exponent} as currency_exponent,
      ${orders.payment_status} as payment_status, ${orders.payments} as payments, ${orders.items} as items,
      ${orders.location}->>'name' as location_name,
      coalesce((${orders.totals}->>'grand_minor')::numeric, 0) as amount
    from ${orders}
    where ${scope ?? sql`true`}
      and ${orders.status} in ('confirmed', 'completed', 'partially_returned', 'fully_returned')
      and ${orders.confirmed_at} >= ((${currentStart} - ${span}) at time zone ${zone})
      and ${orders.confirmed_at} <= now()
  `;
  const [result] = await db.execute<{
    timeline: Timeline[]; heat: Heat[]; products: Ranking[]; payments: Ranking[]; statuses: Ranking[];
    sites: MoneyRanking[];
  }>(sql`
    with scoped as materialized (${reportOrders}),
    current_orders as (select * from scoped where local_at >= ${currentStart}),
    counted as (
      select date_bin(${step}, case when local_at < ${currentStart} then local_at + ${span} else local_at end, ${currentStart}) as bucket,
        currency_code, currency_exponent,
        count(*) filter (where local_at >= ${currentStart})::integer as orders,
        count(*) filter (where local_at < ${currentStart})::integer as prior_orders,
        coalesce(sum(amount) filter (where local_at >= ${currentStart} and payment_status = 'paid'), 0)::text as paid,
        coalesce(sum(amount) filter (where local_at < ${currentStart} and payment_status = 'paid'), 0)::text as prior_paid
      from scoped group by 1, 2, 3
    ),
    currencies as (
      select distinct currency_code, currency_exponent from scoped
      union all
      select ${currencyCode}::varchar, ${currencyExponent}::integer where not exists (select 1 from scoped)
    ),
    timeline as (
      select buckets.bucket, currencies.currency_code, currencies.currency_exponent,
        coalesce(counted.orders, 0) as orders, coalesce(counted.prior_orders, 0) as prior_orders,
        coalesce(counted.paid, '0') as paid, coalesce(counted.prior_paid, '0') as prior_paid
      from generate_series(${currentStart}, ${currentStart} + ${span} - ${step}, ${step}) as buckets(bucket)
      cross join currencies
      left join counted using (bucket, currency_code, currency_exponent)
    ),
    heat as (
      select extract(isodow from local_at)::integer as day, (extract(hour from local_at)::integer / 4 * 4) as hour,
        count(*)::integer as count from current_orders group by 1, 2
    ),
    products as (
      select item->>'name' as label, sum(greatest((item->>'qty')::integer - coalesce((item->>'returned_qty')::integer, 0), 0))::integer as value
      from current_orders cross join lateral jsonb_array_elements(items) as item
      where item->>'name' is not null and jsonb_typeof(item->'qty') = 'number' group by 1 order by 2 desc, 1 limit 8
    ),
    payments as (
      select payment->>'method' as label, count(*)::integer as value
      from current_orders cross join lateral jsonb_array_elements(payments) as payment
      where payment->>'method' in ('Cash', 'UPI', 'Card') and coalesce(payment->>'is_pay_later', 'false') = 'false' group by 1
    ),
    statuses as (
      select ${orders.status} as label, count(*)::integer as value from ${orders}
      where ${scope ?? sql`true`} and ${orders.created_time} >= (${currentStart} at time zone ${zone})
        and ${orders.created_time} <= now() group by ${orders.status}
    ),
    sites as (
      select coalesce(location_name, 'Unknown location') as label, currency_code, currency_exponent, sum(amount)::text as value
      from current_orders where payment_status = 'paid' group by 1, 2, 3
    )
    select
      coalesce((select jsonb_agg(timeline order by bucket) from timeline), '[]') as timeline,
      coalesce((select jsonb_agg(heat) from heat), '[]') as heat,
      coalesce((select jsonb_agg(products order by value desc, label) from products), '[]') as products,
      coalesce((select jsonb_agg(payments order by label) from payments), '[]') as payments,
      coalesce((select jsonb_agg(statuses order by label) from statuses), '[]') as statuses,
      coalesce((select jsonb_agg(sites order by label) from sites), '[]') as sites
  `);
  return result;
}
