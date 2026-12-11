// No API, documents, financial records, auth responses or private files are cached.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
self.addEventListener('push', event => {
 let payload = {title:'MTS CONTROL',body:'Você tem uma nova atualização. Abra seu workspace.'}
 try { const incoming=event.data?.json(); if(incoming?.title)payload.title=String(incoming.title).slice(0,100) } catch {}
 event.waitUntil(self.registration.showNotification(payload.title,{body:payload.body,icon:'/mts-arts.png',tag:'mts-update',data:{url:'/'}}))
})
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.openWindow('/notificacoes'))})
