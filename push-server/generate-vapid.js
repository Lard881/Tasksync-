import webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();

console.log('\n=== TaskSync VAPID Keys ===');
console.log('Add BOTH to push-server/.env (and Render Environment Variables):');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('\nAdd ONLY the public key to the root frontend .env (and Netlify):');
console.log(`VITE_VAPID_PUBLIC_KEY=${keys.publicKey}\n`);
