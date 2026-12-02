(()=>{
  const button=document.querySelector('#back-to-top');
  if(!button)return;
  const sync=()=>{button.hidden=window.scrollY<450};
  window.addEventListener('scroll',sync,{passive:true});
  window.addEventListener('pageshow',sync);
  button.addEventListener('click',()=>window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));
  sync();
})();
