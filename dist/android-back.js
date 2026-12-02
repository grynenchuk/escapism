/* Keep in-app screens in browser history so Android Back returns inside the app. */
(()=>{
 let routes=new Map(),current=null,next=0,restoring=false,account=null;
 const original={communityPage,communityMessages,openConversation,socialAuthorPage,openLiteraryCommunity,createDirectChatForm,createGroupChatForm,addGroupMembersForm};
 function route(key,render){
  if(restoring||!window.escapismSignedIn)return;
  const box=document.querySelector('#community-content');if(!box&&current)return;
  const user=window.escapismSocial?.myId?.()||null;
  if(account!==user){routes.clear();current=null;account=user}
  if(current?.key===key)return;
  if(current){current.scroll=window.scrollY;routes.set(current.id,current)}
  const item={id:++next,key,render,scroll:0};routes.set(item.id,item);
  try{let data={...(history.state||{}),escBack:item.id};if(current)history.pushState(data,'',location.href);else history.replaceState(data,'',location.href);current=item}catch{}
 }
 function base(tab){original.communityPage(tab)}
 communityPage=function(tab='home'){
  route('tab:'+tab,()=>base(tab));return original.communityPage.apply(this,arguments)
 };
 communityMessages=function(box){
  if(communityTab==='messages')route('tab:messages',()=>base('messages'));
  return original.communityMessages.apply(this,arguments)
 };
 openConversation=function(id,person,group=null){
  let tab=communityTab;
  route('chat:'+(group?'group:':'direct:')+id,()=>{base(tab);return original.openConversation(id,person,group)});
  return original.openConversation.apply(this,arguments)
 };
 socialAuthorPage=function(author){
  if(author){let tab=communityTab;route('author:'+author.user_id,()=>{base(tab);return original.socialAuthorPage(author)})}
  return original.socialAuthorPage.apply(this,arguments)
 };
 openLiteraryCommunity=function(id,origin='mycommunities'){
  let tab=communityTab;route('community:'+id,()=>{base(tab);return original.openLiteraryCommunity(id,origin)});
  return original.openLiteraryCommunity.apply(this,arguments)
 };
 function form(name,key,args){let tab=communityTab;route(key,()=>{base(tab);return original[name](document.querySelector('#community-content'),...args)});return original[name](document.querySelector('#community-content'),...args)}
 createDirectChatForm=function(){return form('createDirectChatForm','new:direct',[])};
 createGroupChatForm=function(){return form('createGroupChatForm','new:group',[])};
 addGroupMembersForm=function(box,group){let tab=communityTab;route('group:add:'+group.id,()=>{base(tab);return original.addGroupMembersForm(document.querySelector('#community-content'),group)});return original.addGroupMembersForm.apply(this,arguments)};
 window.addEventListener('popstate',event=>{
  const target=routes.get(event.state?.escBack);if(!target||account!==(window.escapismSocial?.myId?.()||null))return;
  if(current){current.scroll=window.scrollY;routes.set(current.id,current)}
  current=target;restoring=true;
  try{let result=target.render();Promise.resolve(result).catch(()=>{}).finally(()=>requestAnimationFrame(()=>window.scrollTo({top:target.scroll||0,behavior:'auto'})))}finally{restoring=false}
 });
})();
