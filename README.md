# Nest Controller

A minimal web app to control your Google Nest thermostat remotely via the Smart Device Management API.

## Deploy to Vercel

### 1. Push to GitHub
```bash
git init
git add .
git commit -m "Initial commit"
gh repo create nest-controller --public --push
# or push to an existing repo
```

### 2. Import to Vercel
- Go to vercel.com → New Project → import your repo
- Set project name to `johnpapanest`

### 3. Add Environment Variables in Vercel
In your Vercel project → Settings → Environment Variables, add:

| Key | Value |
|-----|-------|
| `GOOGLE_CLIENT_ID` | your client ID |
| `GOOGLE_CLIENT_SECRET` | your client secret |
| `NEST_PROJECT_ID` | your device access project ID |
| `NEXT_PUBLIC_BASE_URL` | `https://johnpapanest.vercel.app` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | your client ID (same as above) |
| `NEXT_PUBLIC_NEST_PROJECT_ID` | your device access project ID (same as above) |

> ⚠️ Do NOT commit `.env.local` to GitHub — it's already in .gitignore.

### 4. Deploy
Vercel will auto-deploy on push. Visit `https://johnpapanest.vercel.app`.

## Usage
1. Click "Sign in with Google"
2. Authorize the app with the Google account linked to your Nest
3. Control temperature and mode from the dashboard

## Features
- View current temperature and humidity
- Switch between Heat / Cool / Heat•Cool / Off modes  
- Set temperature setpoint (°F)
- Live HVAC status indicator
- Token refresh — stays logged in automatically
