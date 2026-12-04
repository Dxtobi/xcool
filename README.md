# xcool

**Study, locked in.**

A mobile-first exam preparation app with offline support, adaptive learning, and real-time content updates.

## Features

- 📚 **5 courses** with 96 lessons and 97 audio chapters
- 🎴 **Flashcards + Quizzes**: multiple choice, true/false, fill-in-the-blank, matching
- 📖 **Reader**: listen while you read, on-device voice works offline
- 🔁 **Spaced Review**: turn mistakes into mastery
- 📱 **Offline-first**: works without internet after first launch
- 🔄 **Silent updates**: new content downloads automatically when online
- 🌙 **Dark mode**: easier on the eyes at night

## Getting Started

### Prerequisites

- Node.js 20+
- Python 3.11+ (for content generation)
- Java 21+ / Android SDK (for Android builds)

### Development

```bash
# Install dependencies
cd exam-prep-app
npm install

# Run local server
npm run serve

# Open http://localhost:4173

# Build for production
npm run build
```

### Android Build

```bash
# Sync Capacitor
npx cap sync android

# Open in Android Studio
npx cap open android

# Or build APK from CLI
cd android && ./gradlew assembleDebug
```

### Content Regeneration

Content is auto-generated from source `.docx` / `.pdf` files in the repo root.

```bash
# Regenerate content pack
python3 tools/build_content.py --root . --out exam-prep-app/www

# Output:
# - exam-prep-app/www/content/pack.json
# - exam-prep-app/www/content/manifest.json
# - exam-prep-app/www/content/courses/*.json
# - exam-prep-app/www/js/data/content.generated.js
```

## Architecture

- **Frontend**: Vanilla JS SPA with hash router, no framework
- **Styling**: Custom CSS with CSS variables, Ink base + lime/violet accents
- **Fonts**: Inter + Space Grotesk (variable, bundled)
- **Icons**: Inline SVG, handcrafted 24x24 set
- **Storage**: 
  - `localStorage`: user preferences (dark mode, focus mode)
  - `IndexedDB`: content pack cache, user-uploaded docs
- **Offline**: Service worker caches shell + content
- **Mobile**: Capacitor 6, Android SDK 36, minimum API 24

## Content Sources

| Code | Course | Units | Lessons |
|------|--------|-------|---------|
| CSC 409 | Computer & Information Security | 14 | 33 |
| CSC 401 | Artificial Intelligence | 10 | 37 |
| CSC 411 | Computer Networks | 9 | 11 |
| CSC 413 | Compilers | 5 | 10 |
| CSC 407 | Queueing Theory | 2 | 5 |

## CI/CD

- **Content workflow**: Regenerates content on doc changes, deploys to GitHub Pages for OTA updates
- **Android workflow**: Builds debug/release APKs on every push

## License

Private project for educational use.

---

Built with ❤️ for students who want to lock in. 🎯
