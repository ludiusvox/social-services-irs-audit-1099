# Privacy Policy for LedgerLens

**Effective Date**: October 30, 2026  
**Application Name**: LedgerLens (`com.ledgerlens.app`)  
**License**: MIT License  

---

## 1. Overview
LedgerLens ("the Application") is an offline-first, mobile tax ledger and audit engine designed for 1099 independent contractors, gig workers, and benefit recipients. Your privacy is paramount. LedgerLens does not sell, rent, track, or collect your personal or financial information on external servers.

---

## 2. Information Storage & Collection

### On-Device Local Storage
- All financial records, Schedule C line items, tax safe-harbor calculations, receipt images, and audit verification data are stored **locally on your device** using embedded NoSQL persistent database technology (Dexie.js / IndexedDB).
- We do not operate external database servers that receive or store your financial ledger entries.

---

## 3. Data Sharing Restrictions

LedgerLens operates under a **Strict Non-Sharing Policy**:

- **No Automatic External Transmission**: Your data never leaves your device automatically.
- **User-Initiated Sharing (Text & Email Only)**: Data, reports, or PDF tax verification packages are transmitted **only when explicitly initiated by you** through standard system dialogs (e.g., sending an export or receipt via **SMS/Text** or **Email**).
- **Remote Image URLs**: If you attach a receipt that references a remote (http/https) image URL, the app fetches that URL only when you initiate a ZIP export containing it. No other network requests carry your ledger data.
- **No Third-Party Brokers or Analytics**: We do not share, sell, or disclose your data to third-party ad networks, data brokers, or telemetry services.

---

## 4. Device Permissions

LedgerLens requests only minimal device permissions required for core utility:
- **Camera / Storage Access**: Used exclusively for capturing and saving receipt photos to your local receipt vault.
- **Internet Permission**: Used solely for standard web runtime components and user-initiated email/text file sharing interfaces.

---

## 5. Software License (MIT License)

LedgerLens is open-source software provided under the terms of the **MIT License**:

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 6. Contact & Inquiries

For questions regarding this privacy policy or source code, visit our official repository:  
[https://github.com/ludiusvox/social-services-irs-audit-1099](https://github.com/ludiusvox/social-services-irs-audit-1099)
