# iPhone App Store submission (Houzeey)

The iPhone build is ready but has **not** been built or submitted. Do both only when Adam says go
(the Apple Developer Program costs US$99 a year).

## 1. Build and submit (later)

In the `mobile` folder:

```
npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform ios --profile production
```

The first build asks you to sign in to your Apple Developer account and lets EAS create the
certificates. The build number goes up by itself (`autoIncrement` in `eas.json`).
Bundle ID: `com.houzeey.app`. Version: `1.0.0` (in `app.json`).

## 2. App Review login (App Store Connect → App Review Information)

- Sign-in required: yes
- Username: `appreview@houzeey.com`
- Password: in `C:\Users\aslam\Documents\Houzeey-App-Review-login.txt` (never in the code or chat)
- The account is "Apple Review", marked ID-verified, and owns one test home labelled
  "TEST HOME - Apple App Review only (not a real property)". Only that login can see it, and it
  can never be published.

Suggested review notes:

> Houzeey lets Australian home owners advertise their own home for sale. Sign in with the demo
> account above. The Sell tab shows the account's test home (a private draft that only this login
> can see). Buyers can report a listing ("Report this listing"), report a comment or message
> (press and hold), report or block a person ("Report or block" in a conversation, "Block owner"
> on a listing), and unblock people in Account → Blocked people. Reports reach Houzeey and are
> checked within 24 hours. Accounts can be deleted in Account → Delete account. ID checks are done
> by Didit in the browser; the app receives only the result.

## 3. App Privacy answers (App Store Connect → App Privacy)

Tracking: **No** (Houzeey doesn't track people across other companies' apps or websites).

Data collected, all **linked to the user**, **not used for tracking**, purpose **App Functionality**:

| Apple category | What it is in Houzeey |
| --- | --- |
| Contact Info → Name | Account name |
| Contact Info → Email Address | Login and notices |
| Contact Info → Phone Number | Optional, on the profile |
| User Content → Photos or Videos | Listing photos and video tours |
| User Content → Emails or Text Messages | Messages between buyers and owners |
| User Content → Other User Content | Listings, comments, offers, live chat |
| Identifiers → User ID | Account ID |

Not collected by the app: location, contacts, browsing history, health, financial or payment
details, advertising data. Didit's ID check runs in the browser and Houzeey keeps only the result.

The same list is in `mobile/app.json` (`ios.privacyManifests`), which goes into the app's
privacy manifest. If the app starts collecting anything new, update both.

## 4. Apple's rules this app now meets

- Account deletion inside the app (Account → Delete account), deleted straight away.
- People who post and message each other: report listings, comments, messages and people;
  block people; a Blocked people list; Terms with a no-tolerance rule, shown at sign-up.
- Browsing works without an account; sign-in is only needed to act (save, message, offer, sell).
- Camera, photo and microphone messages explain why they're needed.
