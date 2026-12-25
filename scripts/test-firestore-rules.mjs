import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, setDoc, updateDoc, writeBatch } from "firebase/firestore";

const projectId = "demo-tokfxe";
const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
const env = await initializeTestEnvironment({
  projectId,
  firestore: { rules },
});

const postData = (postId, userId, commentsCount = 1) => ({
  postId,
  userId,
  createdAt: "2026-12-22T00:00:00.000Z",
  caption: "rules test",
  visibility: "private",
  likesCount: 0,
  commentsCount,
  viewsCount: 0,
});

const commentData = (postId, commentId, userId) => ({
  postId,
  commentId,
  userId,
  text: "test comment",
  createdAt: "2026-12-22T00:00:00.000Z",
});

async function seed(postId, comments) {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "posts", postId), postData(postId, "post-owner", comments.length));
    for (const comment of comments) {
      await setDoc(
        doc(db, "posts", postId, "comments", comment.commentId),
        commentData(postId, comment.commentId, comment.userId),
      );
    }
  });
}

async function deleteCommentAtomically(db, postId, commentId, marker = commentId, nextCount = 0) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "posts", postId, "comments", commentId));
  batch.update(doc(db, "posts", postId), {
    commentsCount: nextCount,
    lastCommentMutationId: marker,
  });
  return batch.commit();
}

try {
  // The author of a comment can delete it and decrement the parent counter
  // even after the post changes to private and the commenter loses read access.
  await seed("private-post-own-delete", [
    { commentId: "own-comment", userId: "commenter" },
  ]);
  await assertSucceeds(
    deleteCommentAtomically(
      env.authenticatedContext("commenter").firestore(),
      "private-post-own-delete",
      "own-comment",
    ),
  );

  // The post owner retains the ability to moderate comments.
  await seed("private-post-owner-delete", [
    { commentId: "owner-moderated-comment", userId: "commenter" },
  ]);
  await assertSucceeds(
    deleteCommentAtomically(
      env.authenticatedContext("post-owner").firestore(),
      "private-post-owner-delete",
      "owner-moderated-comment",
    ),
  );

  // A different user cannot delete somebody else's comment or decrement its counter.
  await seed("private-post-other-user", [
    { commentId: "protected-comment", userId: "commenter" },
  ]);
  await assertFails(
    deleteCommentAtomically(
      env.authenticatedContext("other-user").firestore(),
      "private-post-other-user",
      "protected-comment",
    ),
  );

  // Deleting a comment alone must not leave the parent aggregate counter stale.
  await seed("private-post-delete-only", [
    { commentId: "delete-without-counter", userId: "commenter" },
  ]);
  await assertFails(
    deleteDoc(
      doc(
        env.authenticatedContext("commenter").firestore(),
        "posts",
        "private-post-delete-only",
        "comments",
        "delete-without-counter",
      ),
    ),
  );

  // A counter decrement without deleting the matching comment is rejected.
  await seed("private-post-counter-only", [
    { commentId: "still-present-comment", userId: "commenter" },
  ]);
  await assertFails(
    updateDoc(
      doc(
        env.authenticatedContext("commenter").firestore(),
        "posts",
        "private-post-counter-only",
      ),
      { commentsCount: 0, lastCommentMutationId: "still-present-comment" },
    ),
  );

  // The mutation marker must identify the exact comment removed in this batch.
  await seed("private-post-wrong-marker", [
    { commentId: "removed-comment", userId: "commenter" },
    { commentId: "different-comment", userId: "commenter" },
  ]);
  await assertFails(
    deleteCommentAtomically(
      env.authenticatedContext("commenter").firestore(),
      "private-post-wrong-marker",
      "removed-comment",
      "different-comment",
      1,
    ),
  );


  // A notification recipient can mark their own notification as read.
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "notifications", "recipient-notification"), {
      recipientId: "notification-owner",
      isRead: false,
      text: "gift notification",
    });
  });
  await assertSucceeds(
    updateDoc(
      doc(env.authenticatedContext("notification-owner").firestore(), "notifications", "recipient-notification"),
      { isRead: true },
    ),
  );

  // Other users cannot change the read state or any other notification field.
  await assertFails(
    updateDoc(
      doc(env.authenticatedContext("another-user").firestore(), "notifications", "recipient-notification"),
      { isRead: true },
    ),
  );
  await assertFails(
    updateDoc(
      doc(env.authenticatedContext("notification-owner").firestore(), "notifications", "recipient-notification"),
      { isRead: true, recipientId: "another-user" },
    ),
  );

  console.log("FIRESTORE_RULES_REGRESSION_TESTS_OK");
} finally {
  await env.cleanup();
}
