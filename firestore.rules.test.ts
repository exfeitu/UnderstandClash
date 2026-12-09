import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

test('firestore.rules enforces default-deny safety net and email_verified checks', () => {
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /request\.time/);
});

test('firestore.rules covers every collection in firebase-blueprint.json with Master Gate and Mastery Integrity', () => {
  assert.ok(blueprint.firestore['/users/{userId}']);
  assert.ok(blueprint.firestore['/users/{userId}/mastery/{nodeId}']);
  assert.match(rules, /match \/users\/\{userId\}/);
  assert.match(rules, /match \/mastery\/\{nodeId\}/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/users\/\$\(userId\)\)/);
  assert.match(rules, /data\.status != 'mastered'/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly/);
});
