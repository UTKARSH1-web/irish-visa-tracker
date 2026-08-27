# Irish Visa Decision Tracker (Real Data)

Ye static website (HTML + CSS + JS) New Delhi Visa Office (NDVO) ka **real, roz update hone wala** visa decision data dikhati hai. NDVO har din approx. **11:00 AM IST** ko us saal ke ab tak ke saare visa outcomes ek `.ods` spreadsheet mein publish karta hai:

> Source: https://www.ireland.ie/en/india/newdelhi/services/visas/processing-times-and-decisions/

Website khud us file ko browser se nahi fetch kar sakti (CORS block karta hai), isliye ek automated background job real data nikaal ke ek JSON file mein daal deta hai, jise website load karti hai.

## 📁 Folder structure

```
irish-visa-tracker/
├── index.html                          → Page structure
├── css/style.css                       → Poora design
├── js/script.js                        → data/decisions.json fetch + search/render logic
├── data/decisions.json                 → REAL DATA yahan aata hai (auto-generated, hath se mat edit karo)
├── scripts/update-decisions.mjs        → NDVO se data khींchne wala Node script
├── package.json                        → Node dependency (xlsx parser)
├── .github/workflows/update-decisions.yml → Daily automation (GitHub Actions)
├── assets/favicon.svg
├── netlify.toml
└── README.md
```

## 🔩 Real data kaise aata hai (pipeline)

1. **GitHub Actions** har din ek fixed samay par (default: 06:15 UTC = 11:45 AM IST) khud chalta hai.
2. Ye `scripts/update-decisions.mjs` run karta hai, jo:
   - New Delhi ki official page kholta hai
   - Us din ki latest `.ods` file ka link dhoondta hai (filename roz badalta hai)
   - Wo file download karke parse karta hai
   - Result ko `data/decisions.json` mein likh deta hai
3. Agar data badla ho, script us change ko **repo mein commit + push** kar deta hai.
4. Netlify (agar GitHub-connected hai — Option B neeche) us push ko dekh ke **khud site redeploy** kar deta hai.
5. Website load hote hi `data/decisions.json` fetch karti hai aur real decisions dikhati hai.

Matlab: ek baar setup karne ke baad, tumhe kuch bhi manually karne ki zaroorat nahi — site khud-ba-khud roz fresh data dikhayegi.

## ⚠️ Zaroori: pehli baar chalane se pehle ye padho

Sarkari `.ods` file ke andar columns ke exact naam (jaise "Application Number" ya kuch aur) live file dekhe bina pata nahi chal sakte the — wo roz-badalne wali government file hai. Isliye `scripts/update-decisions.mjs` mein `mapRow()` function ke andar column names ka **best-guess** daala gaya hai.

**Pehli baar ye zaroor karo:**

```bash
npm install
LOG_RAW=1 npm run update-decisions
```

Ye terminal mein file ke pehle 5 raw rows print karega. Un rows ke actual column headers dekho (jaise `"Application Number"`, `"Decision"`, etc.) aur agar wo `mapRow()` mein likhe hue names se match nahi karte, to `scripts/update-decisions.mjs` file kholke `mapRow()` function ke andar sahi column names daal do. Ek baar sahi ho jaye, phir kabhi touch karne ki zaroorat nahi.

## 🖥️ Local par test kaise karein

```bash
npm install
npm run update-decisions   # real data ek baar khींch ke data/decisions.json banayega
```

Fir `index.html` ko browser mein kholo (ya VS Code "Live Server" use karo — seedha double-click karoge to kabhi kabhi `fetch()` local file restriction ki wajah se fail ho sakta hai, isliye Live Server better hai local testing ke liye).

## 🐙 GitHub par kaise daalein

1. GitHub par ek naya **empty repository** banao, naam do jaise `irish-visa-tracker`.
2. Terminal mein:

```bash
git init
git add .
git commit -m "Initial commit - Irish visa decision tracker"
git branch -M main
git remote add origin https://github.com/<your-username>/irish-visa-tracker.git
git push -u origin main
```

Push hote hi GitHub Actions workflow automatically enable ho jayega (`.github/workflows/update-decisions.yml` already repo mein hai).

### Workflow ko manually bhi chala sakte ho

GitHub repo → **Actions** tab → "Update visa decisions" workflow → **"Run workflow"** button. Isse turant test kar sakte ho bina 11:45 AM IST tak wait kiye.

## 🚀 Netlify par deploy kaise karein

**GitHub-connected deploy hi use karo (real data ke liye zaroori hai)** — drag & drop wala tarika is baar kaam nahi karega achhe se, kyunki data GitHub Actions se hi update hota hai.

1. [app.netlify.com](https://app.netlify.com) par login karo.
2. **"Add new site" → "Import an existing project"**.
3. **GitHub** connect karo, apna `irish-visa-tracker` repo select karo.
4. Build settings:
   - **Build command:** khaali chhod do
   - **Publish directory:** `.`
5. **"Deploy site"** click karo.

Ab jab bhi GitHub Actions naya data commit karega, Netlify khud naya version deploy kar dega. Poora cycle: **11:45 AM IST → GitHub Actions data khींchta hai → commit → Netlify redeploy → live site par naya data.**

## 🔍 Sirf New Delhi kyun?

Sirf New Delhi Visa Office hi roz (11 AM IST) update hota hai. Baaki offices (Dublin, Abu Dhabi, Ankara, Abuja) **weekly** PDF publish karte hain, alag format mein. Agar unhe bhi add karna ho:

- Har office ke liye `scripts/update-decisions.mjs` jaisa alag parsing logic likhna padega (kyunki wo PDF format mein hote hain, spreadsheet nahi)
- Sabka data ek hi `data/decisions.json` mein combine kar sakte ho (`office` field se differentiate karke)

Filhaal ye sirf New Delhi cover karta hai, jo tumne poocha tha (daily, ~11 AM update).

## ✏️ Design/text customize

- Colors: `css/style.css` ke top `:root {}` mein
- Fonts: `index.html` `<head>` mein Google Fonts link
- Text: `index.html` mein seedha edit karo

## Suggestion form

"Name + Suggestion" form abhi sirf ek thank-you message dikhata hai, kahin save nahi karta. Isko [Netlify Forms](https://docs.netlify.com/manage/forms/setup/) se jodna sabse aasan hoga (bas `<form>` tag mein `netlify` attribute add karna hota hai) kyunki tum already Netlify use kar rahe ho.
