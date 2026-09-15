const express = require('express');
const { resolve } = require('path');
const admin = require('firebase-admin');
require('dotenv').config(); // Add this line at the top

const app = express();
const port = 3010;

// Use environment variables
const serviceAccount = {
  type: process.env.FIREBASE_TYPE,
  project_id: process.env.FIREBASE_PROJECT_ID,
  private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
  private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
  client_email: process.env.FIREBASE_CLIENT_EMAIL,
  client_id: process.env.FIREBASE_CLIENT_ID,
  auth_uri: process.env.FIREBASE_AUTH_URI,
  token_uri: process.env.FIREBASE_TOKEN_URI,
  auth_provider_x509_cert_url: process.env.FIREBASE_AUTH_PROVIDER_CERT_URL,
  client_x509_cert_url: process.env.FIREBASE_CLIENT_CERT_URL,
  universe_domain: process.env.FIREBASE_UNIVERSE_DOMAIN,
};

// Load the JSON file directly using standard Node.js require
const serviceAccountUrl = require('./service-account.json');

// Initialize Firebase Admin
admin.initializeApp(
  {
    credential: admin.credential.cert(serviceAccount), //credential: admin.cert(serviceAccountUrl),
    projectId: process.env.FIREBASE_PROJECT_ID || 'football2024-f741a',
  },
  'dest'
);

const auth = admin.auth();
const db = admin.firestore();

// CONFIGURATION: Change this to your target Firestore collection name
const FIRESTORE_COLLECTION = 'users';

app.use(express.static('static'));

app.get('/', (req, res) => {
  res.sendFile(resolve(__dirname, 'pages/index.html'));
});

app.listen(port, () => {
  console.log(`Example app listening at http://localhost:${port}`);
});

async function findMissingUsers() {
  let nextPageToken;
  let totalChecked = 0;
  let missingCount = 0;

  console.log('Starting scan...');

  try {
    do {
      const listUsersResult = await auth.listUsers(1000, nextPageToken);
      const authUsers = listUsersResult.users;

      if (authUsers.length === 0) break;

      totalChecked += authUsers.length;

      const uids = authUsers.map((user) => user.uid);
      const batchSize = 30;
      const existingUids = new Set();

      for (let i = 0; i < uids.length; i += batchSize) {
        const chunk = uids.slice(i, i + batchSize);

        const snapshot = await db
          .collection(FIRESTORE_COLLECTION)
          .where(admin.firestore.FieldPath.documentId(), 'in', chunk)
          .select()
          .get();

        snapshot.forEach((doc) => existingUids.add(doc.id));
      }

      authUsers.forEach((user) => {
        if (!existingUids.has(user.uid)) {
          missingCount++;
          console.log(
            `[MISSING] UID: ${user.uid} | Email: ${user.email || 'No Email'}`
          );
        }
      });

      nextPageToken = listUsersResult.pageToken;
    } while (nextPageToken);

    console.log(`\nScan complete.`);
    console.log(`Total Auth users checked: ${totalChecked}`);
    console.log(`Total users missing Firestore data: ${missingCount}`);
  } catch (error) {
    console.error('Error scanning users:', error);
  }
}

// Run the function
findMissingUsers();
