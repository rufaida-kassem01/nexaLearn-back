# Merging and Resolving Conflicts

Merging combines changes from different branches.

## Basic Merge
```bash
# Switch to the branch you want to merge INTO
git checkout main

# Merge the feature branch
git merge feature-login
```

## Fast-Forward vs Three-Way Merge
- **Fast-forward**: The target branch has no new commits
- **Three-way merge**: Both branches have diverged — Git creates a merge commit

## Merge Conflicts
Conflicts happen when two branches modify the same part of a file.

### Resolving a Conflict
1. Git marks the conflicted file:
```
<<<<<<< HEAD
console.log("Hello");
=======
console.log("Hi");
>>>>>>> feature-login
```

2. Edit the file to keep the correct version
3. Remove the conflict markers
4. Stage and commit:
```bash
git add index.js
git commit -m "Resolve merge conflict"
```