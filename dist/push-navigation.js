/* Draft: call after an authenticated session is restored. */
function openPushDestination(){
 const url=new URL(location.href),room=url.searchParams.get('mafia-room')||sessionStorage.getItem('escapism-mafia-room-intent'),page=url.searchParams.get('notification')||sessionStorage.getItem('escapism-push-intent');
 let storedContest;
 try{storedContest=JSON.parse(sessionStorage.getItem('escapism-contest-intent')||'null')}catch{}
 const contest=url.searchParams.get('contest')||storedContest?.contest,round=url.searchParams.get('round')||storedContest?.round;
 const validContest=page==='contests'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(contest||'')&&/^[1-3]$/.test(round||'');
 const validRoom=typeof room==='string'&&/^[0-9a-f-]{36}$/i.test(room);
 if(!validRoom&&!['messages','friends','notifications','contests','home','mafia'].includes(page))return false;
 if(!window.escapismSignedIn)return false;
 if(validRoom)window.escapismMafiaRoomIntent=room;
 currentMode='community';simHUD();communityPage(validRoom?'mafia':page,{deferContent:validContest});
 if(validContest)void openContestDetails(contest,'contests',Number(round));
 sessionStorage.removeItem('escapism-push-intent');sessionStorage.removeItem('escapism-contest-intent');sessionStorage.removeItem('escapism-mafia-room-intent');let cleanUrl=new URL(location.href);cleanUrl.searchParams.delete('notification');cleanUrl.searchParams.delete('mafia-room');if(validContest){cleanUrl.searchParams.set('section','contests');cleanUrl.searchParams.set('contest',contest);cleanUrl.searchParams.set('round',String(round))}history.replaceState(history.state,'',cleanUrl.pathname+cleanUrl.search+cleanUrl.hash);
 return true;
}
