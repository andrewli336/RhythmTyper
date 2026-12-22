#!/usr/bin/env node
// Saves the deployed build's version to the RTDB so clients can offer a reload
// The Admin SDK isn't bound by the database rules
import admin from 'firebase-admin';
import { readFileSync } from 'fs';

const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!serviceAccountPath) throw new Error('GOOGLE_APPLICATION_CREDENTIALS environment variable not set');
const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8')) as admin.ServiceAccount & { project_id: string };

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  // The project's default RTDB instance, unless FIREBASE_DATABASE_URL names a different one
  databaseURL: process.env.FIREBASE_DATABASE_URL
    || `https://${serviceAccount.project_id}-default-rtdb.firebaseio.com`,
});

// The build's timestamp from the env var, or Date.now() for local testing
const timestamp = Number(process.env.BUILD_TIMESTAMP) || Date.now();
const deployedAt = new Date(timestamp).toISOString();

await admin.database().ref('appVersion/current').set({
  timestamp,
  deployedAt,
  environment: process.env.NODE_ENV || 'production',
});
console.log(`App version set: ${timestamp} (${deployedAt})`);
// Otherwise the open RTDB connection would keep the process running
process.exit(0);
