DEEP DIBO OS 2.0
================

Backend: Node.js + Express
Database: SQLite (Node built-in node:sqlite)
Frontend: HTML / CSS / JavaScript

Requirements
------------
Node.js 22.5+ and npm.

Install
-------
npm install

Run
---
npm start

Development
-----------
npm run dev

Open
----
http://localhost:5000

Default login
-------------
Username: admin
Password: admin123

Environment variables
---------------------
DEEP_DIBO_ADMIN_USER
DEEP_DIBO_ADMIN_PASS
DEEP_DIBO_SECRET
PORT

Notes
-----
- Flask has been removed.
- Go has been removed from the active runtime.
- Python virtual environments are intentionally not included.
- SQLite database is kept so existing local records remain available.
- Uploaded images stay under static/uploads.
