/* Draft: call after an authenticated session is restored. */
function openPushDestination(){
 const url=new URL(location.href),page=url.searchParams.get('notification')||sessionStorage.getItem('escapism-push-intent');
 if(!['messages','friends','notifications','contests','home'].includes(page))return false;
 if(!window.escapismSignedIn)return false;
 currentMode='community';simHUD();communityPage(page);
 sessionStorage.removeItem('escapism-push-intent');url.searchParams.delete('notification');history.replaceState(null,'',url.pathname+url.search+url.hash);
 return true;
}
