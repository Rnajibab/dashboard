# Firestore Security Specification — Weekly Operations & Expense Dashboard

## 1. Data Invariants
1. All weekly reports live strictly under `/users/{userId}/weeklyReports/{weekId}` where `userId` is the authenticated user's `request.auth.uid` and `request.auth.token.email_verified == true`.
2. `weekId` and `userId` must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
3. Every `WeeklyReport` document contains only `['periodLabel', 'startDate', 'revenueStreams', 'expenseItems', 'operationalNotes', 'aiBriefing', 'updatedAt']`.
4. `periodLabel` is a non-empty string (`1..80` chars); `startDate` matches `^\d{4}-\d{2}-\d{2}$`; `operationalNotes` is a string (`<= 5000` chars); `aiBriefing` is either `null` or a string (`<= 20000` chars).
5. `revenueStreams` and `expenseItems` are bounded lists (`<= 50` entries each) to prevent unbounded document bloat.
6. `updatedAt` must always equal `request.time` (server timestamp) on both `create` and `update`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/userA/weeklyReports/2026-12-08_to_2026-12-14` (`request.auth == null`).
2. Cross-user read (`userB` reading `userA`'s `weeklyReports` collection or document).
3. Cross-user write (`userB` creating or updating `userA`'s `weeklyReports` document).
4. Unverified email write (`request.auth.token.email_verified == false`).
5. Shadow field injection on create (`{ ...validReport, isAdmin: true }`).
6. Shadow field injection on update (`{ ...validReport, ownerRole: 'superadmin' }`).
7. Invalid `weekId` path poisoning (`weekId` > 128 chars or containing invalid symbols).
8. Client-spoofed `updatedAt` timestamp (`updatedAt` != `request.time`).
9. Invalid `startDate` format (`startDate: "Dec 8, 2026"` instead of `YYYY-MM-DD`).
10. Unbounded array attack (`revenueStreams` with 51+ entries).
11. Oversized `operationalNotes` string (`> 5000` chars) or `aiBriefing` (`> 20000` chars).
12. Wrong type on `revenueStreams` (`"not-a-list"` instead of array).
