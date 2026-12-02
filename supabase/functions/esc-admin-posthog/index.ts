const OWNER_ID = '5cbbb5f9-52b7-45fc-997e-7579d2270c60';
const ORIGIN = 'https://escapism.top';
const HOSTS = new Set(['https://us.posthog.com', 'https://eu.posthog.com']);
const ROUTES = ['home','feed','books','articles','contests','duels','communities','forum','chat','profile','settings','other'];
const TIMEZONE = 'Europe/Kyiv';
const CORS = {
 'Access-Control-Allow-Origin': ORIGIN,
 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
 'Access-Control-Allow-Methods': 'POST, OPTIONS',
 'Cache-Control': 'private, no-store',
 'Vary': 'Origin',
};
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
 status, headers: {...CORS, 'Content-Type': 'application/json'},
});
const routeFilter = `event = 'esc_page_view' and properties.route_key in (${ROUTES.map(route => "'"+route+"'").join(',')})`;
const period = "timestamp >= now() - INTERVAL 30 DAY AND timestamp <= now()";
const pageViews = `FROM events WHERE ${period} AND ${routeFilter}`;
const count = (value: unknown) => {
 const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
 if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid count');
 return n;
};

Deno.serve(async request => {
 const origin = request.headers.get('origin');
 if (origin && origin !== ORIGIN && origin !== 'https://escapism-literary-life.emmyepisode3.chatgpt.site') return response({status:'forbidden'},403);
 if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:{...CORS,'Access-Control-Allow-Origin':origin || ORIGIN}});
 if (request.method !== 'POST') return response({status:'method_not_allowed'},405);
 const reply = (data: unknown, status = 200) => {
  const result = response(data,status);
  result.headers.set('Access-Control-Allow-Origin',origin || ORIGIN);
  return result;
 };
 const authorization = request.headers.get('authorization');
 if (!authorization || !/^Bearer [\w.-]+$/.test(authorization)) return reply({status:'forbidden'},401);
 const supabase = Deno.env.get('SUPABASE_URL');
 try {
  const identity = await fetch(`${supabase}/auth/v1/user`, {
   headers:{Authorization:authorization,apikey:Deno.env.get('SUPABASE_ANON_KEY') || ''},
   signal:AbortSignal.timeout(5000),
  });
  if (!identity.ok || (await identity.json()).id !== OWNER_ID) return reply({status:'forbidden'},403);
 } catch {
  return reply({status:'unavailable'},503);
 }

 const host = Deno.env.get('POSTHOG_HOST')?.trim().replace(/\/$/,'');
 const project = Deno.env.get('POSTHOG_PROJECT_ID')?.trim();
 const key = Deno.env.get('POSTHOG_PERSONAL_API_KEY')?.trim();
 if (!host || !project || !key) return reply({status:'not_configured'});
 if (!HOSTS.has(host) || !/^\d+$/.test(project)) return reply({status:'invalid_configuration'});
 async function query(hogql: string): Promise<unknown[][]> {
  const result = await fetch(`${host}/api/projects/${project}/query/`, {
   method:'POST', redirect:'error',
   headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
   body:JSON.stringify({query:{kind:'HogQLQuery',query:hogql}}),
   signal:AbortSignal.timeout(9000),
  });
  if (!result.ok) throw new Error('PostHog query failed');
  const data = await result.json();
  if (!Array.isArray(data.results)) throw new Error('Invalid PostHog response');
  return data.results;
 }
 try {
  const [overview, routes, days, hours, funnel] = await Promise.all([
   query(`SELECT count(), uniqExact(distinct_id) ${pageViews}`),
   query(`SELECT properties.route_key, count() ${pageViews} GROUP BY 1 ORDER BY 2 DESC LIMIT 12`),
   query(`SELECT toString(toDate(toTimeZone(timestamp, '${TIMEZONE}'))), count() ${pageViews} GROUP BY 1 ORDER BY 1 LIMIT 31`),
   query(`SELECT toDayOfWeek(toTimeZone(timestamp, '${TIMEZONE}')), toHour(toTimeZone(timestamp, '${TIMEZONE}')), count() ${pageViews} GROUP BY 1,2 LIMIT 168`),
   query(`SELECT countIf(home_events > 0), countIf(home_events > 0 AND login_events > 0 AND last_login >= first_home)
     FROM (SELECT countIf(event = 'esc_page_view' AND properties.route_key = 'home') AS home_events,
      countIf(event = 'esc_auth_start') AS login_events,
      minIf(timestamp, event = 'esc_page_view' AND properties.route_key = 'home') AS first_home,
      maxIf(timestamp, event = 'esc_auth_start') AS last_login
      FROM events WHERE ${period} AND event IN ('esc_page_view','esc_auth_start') GROUP BY distinct_id)`),
  ]);
  return reply({
   status:'connected', views:count(overview[0]?.[0]), visitors:count(overview[0]?.[1]),
   routes:routes.filter(([route]) => typeof route === 'string' && ROUTES.includes(route)).map(([route,n])=>[route,count(n)]),
   days:days.filter(([day])=>typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day)).map(([day,n])=>[day,count(n)]),
   hours:hours.map(([day,hour,n])=>[count(day),count(hour),count(n)]).filter(([day,hour])=>day>=1&&day<=7&&hour<=23),
   funnel:[count(funnel[0]?.[0]),count(funnel[0]?.[1])],
  });
 } catch {
  return reply({status:'unavailable'},502);
 }
});
