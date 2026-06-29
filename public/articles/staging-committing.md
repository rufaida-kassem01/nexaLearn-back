# Staging and Committing

Git has a three-step workflow: **working directory → staging area → repository**.

## The Staging Area
The staging area (or index) lets you selectively choose which changes to include in your next commit.

```bash
# Stage a specific file
git add index.js

# Stage all changes
git add .

# Stage parts of a file
git add -p
```

## Making Commits
```bash
git commit -m "Add login feature"
```

### Best Practices for Commit Messages
- Use the imperative mood ("Add feature" not "Added feature")
- Keep the subject line under 50 characters
- Separate subject from body with a blank line
- Explain why, not what

## Viewing History
```bash
git log
git log --oneline
git log --graph --oneline --all
```