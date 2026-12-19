self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let msg={};
 try{msg=event.data.json()}catch{}
 const test=msg.test===true;
 event.waitUntil(self.registration.showNotification(test?'Dial test':'Need Help',{
 body:test?'This device can receive check-in alerts. No action needed.':'A check-in entered red. Please reach out now.',
 data:{device:msg.device}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
 const device=event.notification.data?.device;
 const url=new URL(self.registration.scope);
 if(/^[a-f0-9]{64}$/.test(device)) url.hash='alert-'+device;
 const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
 const existing=windows.find(c=>c.url===url.href);
 if(existing)return existing.focus();
 return self.clients.openWindow(url.href);
 })());
});