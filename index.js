const admin = require("firebase-admin");

// Initialize apps (your existing code)
const sourceApp = admin.initializeApp(
  {
    credential: admin.credential.cert(require("./source-key.json")),
    projectId: "task-app-ac151",
  },
  "source",
);

const destApp = admin.initializeApp(
  {
    credential: admin.credential.cert(require("./dest-key.json")),
    projectId: "online-task-app-5208a",
  },
  "dest",
);

const sourceDb = sourceApp.firestore();
const destDb = destApp.firestore();

// Transfer a single document AND its subcollections
async function transferDocumentWithSubcollections(sourceDocRef, destDocRef) {
  // 1. Get the document data
  const doc = await sourceDocRef.get();

  if (doc.exists) {
    // 2. Transfer the document itself
    await destDocRef.set(doc.data());
    console.log(`  ✓ Document: ${sourceDocRef.path}`);
  }

  // 3. Get all subcollections of this document
  const collections = await sourceDocRef.listCollections();

  // 4. For each subcollection, transfer all documents
  for (const collection of collections) {
    console.log(`  → Processing subcollection: ${collection.id}`);
    await transferCollection(
      collection.path, // Full path (e.g., 'categories/docId/subcategories')
      destDb,
    );
  }
}

// Transfer a collection (handles nested paths)
async function transferCollection(collectionPath, db = destDb) {
  try {
    const snapshot = await sourceDb.collection(collectionPath).get();

    if (snapshot.empty) {
      console.log(`No documents found in '${collectionPath}'`);
      return;
    }

    let batch = db.batch();
    let count = 0;
    let batchCount = 0;
    const documentsToProcess = [];

    // First, collect all documents
    for (const doc of snapshot.docs) {
      const destDocRef = db.collection(collectionPath).doc(doc.id);

      // Add to batch
      batch.set(destDocRef, doc.data());
      count++;

      // Track for subcollection processing
      documentsToProcess.push({
        sourceRef: sourceDb.doc(`${collectionPath}/${doc.id}`),
        destRef: destDocRef,
      });

      // Commit batch if limit reached
      if (count % 500 === 0) {
        await batch.commit();
        console.log(
          `  Committed batch ${++batchCount} for '${collectionPath}'`,
        );
        batch = db.batch();
      }
    }

    // Commit remaining documents
    if (count % 500 !== 0) {
      await batch.commit();
      if (batchCount > 0 || count > 0) {
        console.log(`  Committed final batch for '${collectionPath}'`);
      }
    }

    console.log(`✓ Transferred ${count} documents from '${collectionPath}'`);

    // Now process subcollections for each document
    for (const { sourceRef, destRef } of documentsToProcess) {
      const subcollections = await sourceRef.listCollections();

      for (const subcollection of subcollections) {
        console.log(
          `\n  📁 Processing subcollection: ${subcollection.id} under ${sourceRef.path}`,
        );
        await transferCollection(subcollection.path, db);
      }
    }
  } catch (error) {
    console.error(`Error transferring '${collectionPath}':`, error);
  }
}

// Alternative: Transfer specific document with all its nested data
async function transferDocumentTree(documentPath) {
  // documentPath example: 'categories/categoryId123'
  const sourceDocRef = sourceDb.doc(documentPath);
  const destDocRef = destDb.doc(documentPath);

  console.log(`\n🚀 Transferring entire document tree: ${documentPath}`);
  await transferDocumentWithSubcollections(sourceDocRef, destDocRef);
  console.log(`✅ Completed transfer of ${documentPath}\n`);
}

// Transfer all subcollections under a specific document
async function transferAllSubcollections(documentPath) {
  const sourceDocRef = sourceDb.doc(documentPath);
  const collections = await sourceDocRef.listCollections();

  console.log(
    `\n📁 Found ${collections.length} subcollections under ${documentPath}`,
  );

  for (const collection of collections) {
    console.log(`\n🔄 Transferring subcollection: ${collection.id}`);
    await transferCollection(collection.path);
  }
}

// Usage examples:

// Option 1: Transfer categories AND all their subcollections
transferCollection("questions");

// Option 2: Transfer specific document tree (e.g., one category)
// transferDocumentTree("categories/specificCategoryId");

// Option 3: Transfer only subcollections of existing documents
// transferAllSubcollections("categories/someCategoryId");
