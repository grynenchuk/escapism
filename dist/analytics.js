(() => {
 const {VITE_POSTHOG_PROJECT_TOKEN: token, VITE_POSTHOG_API_HOST: host} = window.escapismPostHogConfig || {};
 if (!/^phc_[A-Za-z0-9]+$/.test(token || '') || !['https://eu.i.posthog.com','https://us.i.posthog.com'].includes(host)) return;

 const routes = new Map([
  ['home','home'],['feed','feed'],['public-work','feed'],['books','books'],['library','books'],
  ['articles','articles'],['allarticles','articles'],['myarticles','articles'],
  ['contests','contests'],['allcontests','contests'],['judging','contests'],
  ['duels','duels'],['allduels','duels'],['mycommunities','communities'],
  ['allcommunities','communities'],['community','communities'],['forum','forum'],
  ['chat','chat'],['profile','profile'],['author','profile'],['settings','settings'],
 ]);
 let sdk, lastView, failed = false;
 const pending = [];
 function send(event, route) {
  if (sdk) {
   try { sdk.capture(event, route ? {route_key:route} : {}, {transport:'sendBeacon'}); } catch {}
  } else if (!failed && pending.length < 20) pending.push([event,route]);
 }
 window.escapismAnalytics = {
  view(category, {repeat = false} = {}) {
   const route = routes.get(category) || 'other';
   // Keep the logical destination locally so distinct sections in “other” still count.
   if (category === lastView && !repeat) return;
   lastView = category;
   send('esc_page_view',route);
  },
  async authStart() {
   if (lastView === undefined) this.view('home');
   send('esc_auth_start');
   if (!sdk && !failed) await Promise.race([ready,new Promise(resolve=>setTimeout(resolve,350))]);
  },
 };
 const ready = import('./vendor/posthog-1.453.0.js').then(({default:posthog})=>{
  posthog.init(token,{
   api_host:host,
   autocapture:false,
   capture_pageview:false,
   capture_pageleave:false,
   capture_dead_clicks:false,
   capture_performance:false,
   capture_exceptions:false,
   disable_session_recording:true,
   disable_surveys:true,
   disable_external_dependency_loading:true,
   advanced_disable_decide:true,
   advanced_disable_flags:true,
   capture_copied_text:false,
   save_referrer:false,
   store_google:false,
   save_campaign_params:false,
   capture_heatmaps:false,
   mask_all_text:true,
   mask_all_element_attributes:true,
   person_profiles:'never',
   persistence:'localStorage',
   request_batching:false,
   before_send(message) {
    if (!message || !['esc_page_view','esc_auth_start'].includes(message.event)) return null;
    const distinct_id = posthog.get_distinct_id();
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(distinct_id)) return null;
    const properties = {token,distinct_id,$process_person_profile:false};
    if (message.event === 'esc_page_view') {
     const route = message.properties?.route_key;
     if (route !== 'other' && ![...routes.values()].includes(route)) return null;
     properties.route_key = route;
    }
    return {event:message.event,uuid:message.uuid,timestamp:message.timestamp,properties};
   },
  });
  sdk=posthog;
  for (const [event,route] of pending.splice(0)) send(event,route);
 }).catch(()=>{failed=true;pending.length=0;});
})();
