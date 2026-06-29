# Branching Fundamentals

Branches let you work on features independently.

## What is a Branch?
A branch is a movable pointer to a commit. The default branch is called `main` (or `master`).

## Creating and Switching Branches
```bash
# Create a new branch
git branch feature-login

# Switch to it
git checkout feature-login

# Or do both at once
git checkout -b feature-login
```

## Listing Branches
```bash
# Local branches
git branch

# All branches (including remote)
git branch -a
```

## The Golden Rule
Keep your branches focused on a single feature or bug fix. This makes code review easier and enables cleaner history.