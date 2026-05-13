const admin = require('firebase-admin');
const express = require('express');

// Initialize Express (Render needs a web server binding to a port to stay alive)
const app = express();
const port = process.env.PORT || 3000;

app.get('/', (req, res) => {
    res.send('ApexDesk Push Notification Service is running.');
});

// Initialize Firebase Admin
// Make sure to set the GOOGLE_APPLICATION_CREDENTIALS environment variable
// to the path of your Service Account JSON file when deploying,
// OR pass the parsed JSON via an environment variable if your hosting platform prefers that.

try {
    let serviceAccount;
    
    // Check if we have the JSON as an environment variable (often easier on platforms like Render)
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } else {
        // Fallback to local file if it exists (for local testing)
        // You should place your service account json in the backend folder and name it serviceAccountKey.json
        serviceAccount = require('./serviceAccountKey.json');
    }

    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
    });
    
    console.log("Firebase Admin Initialized Successfully");

    const db = admin.firestore();

    // Listen to push_jobs collection
    db.collection('push_jobs').onSnapshot(snapshot => {
        snapshot.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
                const jobData = change.doc.data();
                const jobId = change.doc.id;
                
                console.log(`Processing push job: ${jobId} for user: ${jobData.userId}`);

                try {
                    // 1. Get user's FCM token
                    const userDoc = await db.collection('users').doc(jobData.userId).get();
                    
                    if (userDoc.exists) {
                        const userData = userDoc.data();
                        const fcmToken = userData.fcmToken;

                        if (fcmToken) {
                            // 2. Send the notification
                            const message = {
                                notification: {
                                    title: jobData.title || 'ApexDesk',
                                    body: jobData.body || 'You have a new update.'
                                },
                                token: fcmToken
                            };

                            const response = await admin.messaging().send(message);
                            console.log('Successfully sent message:', response);
                        } else {
                            console.log(`User ${jobData.userId} has no FCM token.`);
                        }
                    } else {
                        console.log(`User document not found for ID: ${jobData.userId}`);
                    }

                    // 3. Delete the job so it doesn't process again
                    await db.collection('push_jobs').doc(jobId).delete();
                    console.log(`Job ${jobId} deleted.`);

                } catch (error) {
                    console.error('Error processing push job:', error);
                }
            }
        });
    }, error => {
        console.error('Firestore listener error:', error);
    });

} catch (error) {
    console.error("Failed to initialize Firebase Admin. Did you provide the Service Account Key?", error);
}

app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
});
