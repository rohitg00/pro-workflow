---
description: Audit session changes and capture learnings and next steps
---

# /wrap-up - Session Wrap-Up

End your Claude Code session with intention.

## Execute This Checklist

### 1. Changes Audit
```bash
git status
git diff --stat
```
- What files were modified?
- Any uncommitted changes?
- Any TODOs left in code?

### 2. Quality Check
```bash
failed=0
for check in lint typecheck test; do
  code=0
  npm run "$check" || code=$?
  printf '%s exit code %d\n' "$check" "$code"
  if [ "$code" -ne 0 ]; then failed=1; fi
done
test "$failed" -eq 0
```
Use the repository’s actual check commands. The npm example assumes all three scripts exist. Run each applicable check independently after the final changes. Report each exit code and the test count. Mark missing checks and zero tests as unverified.

- All checks passing?
- Any warnings to address?

### 3. Learning Capture
- What mistakes were made this session?
- What patterns worked well?
- Any corrections to add to LEARNED?

Format: `[LEARN] Category: Rule`

### 4. Next Session Context
- What's the next logical task?
- Any blockers to note?
- Context to preserve for next time?

### 5. Summary
Write one paragraph:
- What was accomplished
- Current state
- What's next

---

**After completing checklist, ask:** "Ready to end session?"
