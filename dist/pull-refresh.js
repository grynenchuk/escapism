(()=>{
 if(!('ontouchstart' in window)||!matchMedia('(max-width: 760px)').matches)return;
 let startY=0,startX=0,pulling=false,indicator=null,threshold=112,locked=false,gestureClaimed=false;
 function spaceOpen(){return !!document.querySelector('.community-sidebar.is-open, #conversation-list')}
 function atPageTop(){return (document.scrollingElement?.scrollTop??window.scrollY)<=0}
 function blocked(target){return !!target?.closest('button,a,input,textarea,select,label,summary,details,[role="button"],[role="tab"],[role="switch"],[role="dialog"],dialog,[contenteditable="true"],.onboarding-layer,[data-no-refresh],.community-bottom-nav,.home-tabs,.landing-role-list')}
 function ensure(){if(indicator)return indicator;indicator=document.createElement('div');indicator.className='pull-refresh-indicator';indicator.setAttribute('role','status');indicator.setAttribute('aria-live','polite');indicator.textContent='↓ Потягни, щоб оновити';document.body.append(indicator);return indicator}
 function reset(){if(indicator){indicator.classList.remove('is-pulling','is-ready');indicator.style.setProperty('--pull-progress','0')}pulling=false;locked=false;gestureClaimed=false;startY=0;startX=0}
 document.addEventListener('touchstart',e=>{reset();if(spaceOpen()||e.touches.length!==1||!atPageTop()||blocked(e.target))return;startY=e.touches[0].clientY;startX=e.touches[0].clientX;pulling=true},{passive:true});
 document.addEventListener('touchmove',e=>{if(spaceOpen()){reset();return}if(!pulling||e.touches.length!==1)return;let dy=e.touches[0].clientY-startY,dx=e.touches[0].clientX-startX;if(Math.abs(dx)>12||dy<0){reset();return}if(!atPageTop()){reset();return}if(dy<26)return;gestureClaimed=true;if(dy<54)return;e.preventDefault();locked=true;let el=ensure();el.classList.add('is-pulling');el.classList.toggle('is-ready',dy>=threshold);el.style.setProperty('--pull-progress',String(Math.min(1,dy/threshold)));el.textContent=dy>=threshold?'↻ Відпусти, щоб оновити':'↓ Потягни ще, щоб оновити'},{passive:false});
 document.addEventListener('touchend',e=>{if(spaceOpen()){reset();return}if(!pulling)return;let dy=e.changedTouches?.[0]?.clientY-startY;if(locked&&gestureClaimed&&dy>=threshold){let el=ensure();el.classList.add('is-ready');el.textContent='Оновлюємо простір…';setTimeout(()=>{if(spaceOpen())reset();else location.reload()},120)}else reset()},{passive:true});
 document.addEventListener('touchcancel',reset,{passive:true});
})();
