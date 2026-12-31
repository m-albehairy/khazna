// Public web-app identifiers (not secrets): access is controlled by firestore.rules.
const production = {
  apiKey: 'AIzaSyCF4CXr0KSh2Zepil83iJMKDvgiT4edQmE',
  authDomain: 'azna-bdf83.firebaseapp.com',
  projectId: 'azna-bdf83',
  storageBucket: 'azna-bdf83.firebasestorage.app',
  messagingSenderId: '1023488068554',
  appId: '1:1023488068554:web:a3635aedb79a6d5146dd33',
};

// Opened from this computer, the app talks to the local emulator only.
export const useEmulator = ['localhost', '127.0.0.1'].includes(location.hostname);

export const firebaseConfig = useEmulator
  ? { apiKey: 'demo-key', authDomain: 'demo-khazna.firebaseapp.com', projectId: 'demo-khazna' }
  : production;
