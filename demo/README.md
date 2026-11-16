# Demo files

Small files with deliberate bugs, for opening a demo pull request against a **throwaway public repo**. They are never imported by the app and exist only to give the reviewer something real to find. Every credential in them is a fake.

| File             | What a good review should notice                                      |
| ---------------- | --------------------------------------------------------------------- |
| `userService.js` | SQL injection, a hard-coded password, a missing `await`               |
| `cart.js`        | An off-by-one in a loop and a discount that is applied twice          |
| `fetchData.js`   | An empty `catch` and a promise whose rejection nobody handles         |
| `reportJob.js`   | A database query inside a loop (N+1) and an unbounded in-memory cache |

## Try it

1. Create a new public repository and install the AutoReviewer GitHub App on it.
2. Add a README on `main`, then create a branch and add two or three of these files.
3. Open a pull request. The bot posts one review within a minute or two: a summary plus at most five inline comments.
4. Push another commit to the branch. The bot reviews the new commit; pushing the same commit again does nothing, because a commit is reviewed once.
5. Open the dashboard to see the review in the history.
