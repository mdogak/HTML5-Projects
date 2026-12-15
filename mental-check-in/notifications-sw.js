// Foreground-detected alerts only. No push subscription, cache, or background polling.
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const scope=new URL(self.registration.scope);
  const existing=clients.find(c=>{const u=new URL(c.url);return u.origin===scope.origin&&u.pathname.startsWith(scope.pathname)&&u.hash.length>1});
  if(existing)await existing.focus();
  else await self.clients.openWindow(self.registration.scope);
 })());
});
