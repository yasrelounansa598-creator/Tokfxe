import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from "firebase/firestore";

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

  // Username validation must match the web and backend schemas, which allow dots.
  const dottedUsernameDb = env.authenticatedContext("username-dot-user").firestore();
  await assertSucceeds(setDoc(
    doc(dottedUsernameDb, "usernames", "creator.name_7"),
    {
      uid: "username-dot-user",
      username: "creator.name_7",
      createdAt: "2026-12-25T00:00:00.000Z",
    },
  ));
  await assertFails(setDoc(
    doc(dottedUsernameDb, "usernames", "creator-name"),
    {
      uid: "username-dot-user",
      username: "creator-name",
      createdAt: "2026-12-25T00:00:00.000Z",
    },
  ));

  // Conversation document IDs must be bound to their actual participants.
  // A caller cannot create a document under another user's UID to exploit get access.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const uid of ["conversation-attacker", "conversation-recipient", "conversation-other"]) {
      await setDoc(doc(db, "users", uid), { uid, whoCanMessage: "everyone" });
    }
    await setDoc(doc(db, "conversations", "conversation-recipient_conversation-other"), {
      participantIds: ["conversation-attacker", "conversation-other"],
      createdAt: "2026-12-25T00:00:00.000Z",
      updatedAt: "2026-12-25T00:00:00.000Z",
      lastMessage: "private metadata",
      lastMessageAt: "2026-12-25T00:00:00.000Z",
      lastSenderId: "conversation-attacker",
    });
  });
  const recipientDb = env.authenticatedContext("conversation-recipient").firestore();
  await assertFails(getDoc(doc(
    recipientDb,
    "conversations",
    "conversation-recipient_conversation-other",
  )));

  const attackerDb = env.authenticatedContext("conversation-attacker").firestore();
  await assertSucceeds(getDoc(doc(
    attackerDb,
    "conversations",
    "conversation-attacker_conversation-other",
  )));
  const attackerConversation = {
    participantIds: ["conversation-attacker", "conversation-other"],
    createdAt: "2026-12-25T00:00:00.000Z",
    updatedAt: "2026-12-25T00:00:00.000Z",
    lastMessage: "",
    lastMessageAt: "2026-12-25T00:00:00.000Z",
    lastSenderId: "conversation-attacker",
  };
  await assertFails(setDoc(
    doc(attackerDb, "conversations", "conversation-recipient_conversation-attacker"),
    attackerConversation,
  ));
  await assertSucceeds(setDoc(
    doc(attackerDb, "conversations", "conversation-attacker_conversation-recipient"),
    { ...attackerConversation, participantIds: ["conversation-attacker", "conversation-recipient"] },
  ));
  await assertSucceeds(getDoc(doc(
    attackerDb,
    "conversations",
    "conversation-attacker_conversation-recipient",
  )));

  // Signed media URLs may use the Cloudinary account configured for this deployment.
  // Do not pin Firestore authorization to one historical cloud name.
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users", "media-sender"), { uid: "media-sender", whoCanMessage: "everyone" });
    await setDoc(doc(db, "users", "media-recipient"), { uid: "media-recipient", whoCanMessage: "everyone" });
    await setDoc(doc(db, "conversations", "media-sender_media-recipient"), {
      participantIds: ["media-sender", "media-recipient"],
      createdAt: "2026-12-25T00:00:00.000Z",
      updatedAt: "2026-12-25T00:00:00.000Z",
      lastMessage: "",
      lastMessageAt: "2026-12-25T00:00:00.000Z",
      lastSenderId: "media-sender",
    });
  });
  const mediaDb = env.authenticatedContext("media-sender").firestore();
  const mediaMessage = (mediaUrl) => ({
    senderId: "media-sender",
    text: "",
    mediaType: "image",
    mediaUrl,
    createdAt: "2026-12-25T00:00:00.000Z",
  });
  await assertSucceeds(setDoc(
    doc(mediaDb, "conversations", "media-sender_media-recipient", "messages", "configured-cloud"),
    mediaMessage("https://res.cloudinary.com/tokfxe-media/image/upload/sample.jpg"),
  ));
  await assertSucceeds(setDoc(
    doc(mediaDb, "conversations", "media-sender_media-recipient", "messages", "legacy-cloud"),
    mediaMessage("https://res.cloudinary.com/aurmk69h/video/upload/sample.mp4"),
  ));
  await assertFails(setDoc(
    doc(mediaDb, "conversations", "media-sender_media-recipient", "messages", "external-host"),
    mediaMessage("https://example.com/uploads/sample.jpg"),
  ));
  await assertFails(setDoc(
    doc(mediaDb, "conversations", "media-sender_media-recipient", "messages", "lookalike-host"),
    mediaMessage("https://res.cloudinary.com.evil.example/tokfxe/image/upload/sample.jpg"),
  ));

  // Stories must accept the configured Cloudinary account, not a legacy hardcoded account.
  const storyDb = env.authenticatedContext("story-owner").firestore();
  const storyData = (mediaUrl) => ({
    userId: "story-owner",
    displayName: "Story Owner",
    username: "storyowner",
    avatar: "",
    mediaUrl,
    mediaType: "image",
    caption: "rules test",
    createdAt: "2026-12-25T00:00:00.000Z",
    expiresAt: "2026-12-26T00:00:00.000Z",
    visibility: "public",
  });
  await assertSucceeds(setDoc(
    doc(storyDb, "stories", "configured-cloud-story"),
    storyData("https://res.cloudinary.com/tokfxe-media/image/upload/story.jpg"),
  ));
  await assertFails(setDoc(
    doc(storyDb, "stories", "external-host-story"),
    storyData("https://example.com/story.jpg"),
  ));
  await assertFails(setDoc(
    doc(storyDb, "stories", "oversized-media-url"),
    storyData(`https://res.cloudinary.com/tokfxe-media/${"a".repeat(2100)}`),
  ));
  await assertFails(setDoc(
    doc(storyDb, "stories", "oversized-display-name"),
    { ...storyData("https://res.cloudinary.com/tokfxe-media/image/upload/story.jpg"), displayName: "a".repeat(81) },
  ));
  await assertFails(setDoc(
    doc(storyDb, "stories", "oversized-username"),
    { ...storyData("https://res.cloudinary.com/tokfxe-media/image/upload/story.jpg"), username: "a".repeat(31) },
  ));
  await assertFails(setDoc(
    doc(storyDb, "stories", "oversized-avatar"),
    { ...storyData("https://res.cloudinary.com/tokfxe-media/image/upload/story.jpg"), avatar: "a".repeat(2049) },
  ));

  // New video posts must reference media hosted on the exact Cloudinary CDN.
  const postDb = env.authenticatedContext("post-author").firestore();
  const validPost = (postId, mediaType, mediaURL, photos = []) => ({
    postId,
    userId: "post-author",
    author: { uid: "post-author", username: "postauthor" },
    caption: "rules test",
    mediaType,
    mediaURL,
    photos,
    visibility: "public",
    likesCount: 0,
    commentsCount: 0,
    viewsCount: 0,
    createdAt: "2026-12-25T00:00:00.000Z",
  });
  await assertSucceeds(setDoc(
    doc(postDb, "posts", "valid-cloudinary-video"),
    validPost("valid-cloudinary-video", "video", "https://res.cloudinary.com/tokfxe-media/video/upload/sample.mp4"),
  ));
  await assertFails(setDoc(
    doc(postDb, "posts", "external-video"),
    validPost("external-video", "video", "https://example.com/uploads/sample.mp4"),
  ));
  await assertFails(setDoc(
    doc(postDb, "posts", "lookalike-video"),
    validPost("lookalike-video", "video", "https://res.cloudinary.com.evil.example/tokfxe/video.mp4"),
  ));
  await assertSucceeds(setDoc(
    doc(postDb, "posts", "text-post"),
    validPost("text-post", "text", ""),
  ));
  await assertSucceeds(setDoc(
    doc(postDb, "posts", "photo-album"),
    validPost("photo-album", "image", "", [
      "https://res.cloudinary.com/tokfxe-media/image/upload/one.jpg",
      "https://res.cloudinary.com/tokfxe-media/image/upload/two.jpg",
    ]),
  ));

  await assertSucceeds(setDoc(
    doc(postDb, "posts", "ten-photo-album"),
    validPost("ten-photo-album", "image", "", Array.from(
      { length: 10 },
      (_, index) => `https://res.cloudinary.com/tokfxe-media/image/upload/photo-${index}.jpg`,
    )),
  ));
  await assertFails(setDoc(
    doc(postDb, "posts", "lookalike-photo-album"),
    validPost("lookalike-photo-album", "image", "", [
      "https://res.cloudinary.com.evil.example/tokfxe/photo.jpg",
    ]),
  ));
  await assertFails(setDoc(
    doc(postDb, "posts", "external-photo-album"),
    validPost("external-photo-album", "image", "", [
      "https://example.com/uploads/photo.jpg",
    ]),
  ));
  await assertFails(setDoc(
    doc(postDb, "posts", "too-many-photos"),
    validPost("too-many-photos", "image", "", Array.from(
      { length: 11 },
      (_, index) => `https://res.cloudinary.com/tokfxe-media/image/upload/photo-${index}.jpg`,
    )),
  ));

  console.log("FIRESTORE_RULES_REGRESSION_TESTS_OK");
} finally {
  await env.cleanup();
}
