/* Team playbook connection (Firebase). These values come from the Firebase console
   (Project settings > Your apps > Web app). They are not secret: who may read or change
   the team's cards is decided by the security rules in docs/firebase-rules.txt.
   null = sharing is off and the site keeps cards in this browser only. */
window.SB = window.SB || {};
SB.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyABCgZ_4GRGjNTdHz2aEZ5O2OIOLL7N7iQ',
  authDomain: 'scout-card-builder.firebaseapp.com',
  projectId: 'scout-card-builder',
  storageBucket: 'scout-card-builder.firebasestorage.app',
  messagingSenderId: '479517462462',
  appId: '1:479517462462:web:5ef48b3bb579722d1333ef'
};
