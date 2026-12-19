FoundryCast ERP — Windows Desktop (Electron, Cloud-Synced)
============================================================

Requirements on the PC that builds the installer:
1. Node.js (LTS) installed from https://nodejs.org
2. Internet connection (for downloading Electron once and syncing with your cloud server)

How to test or build the Windows .exe installer:
------------------------------------------------
1. Open Command Prompt (cmd) or PowerShell inside this "electron" folder.
   (Tip: Open the "electron" folder in File Explorer, type cmd in the address bar, and press Enter.)

2. Install Electron packages (downloads Electron automatically — first time only):
   npm install

3. Test launching the desktop app right away:
   npm start

4. Build a Windows .exe installer:
   npm run build:win

   Or build a single portable .exe (no installation wizard needed):
   npm run build:portable

5. Find your generated .exe files inside:
   electron\dist\

Notes:
- Once the .exe is built, other Windows PCs do NOT need Node.js or Electron installed.
- You can change the server URL anytime inside the app menu:
  App -> Change Server URL...
- If Google Sign-In blocks an embedded popup on your PC, use:
  App -> Open Current Page in System Browser
