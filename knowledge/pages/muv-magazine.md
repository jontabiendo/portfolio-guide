---
title: MUV Magazine
section: muv-magazine
url: https://muv-magazine-web.onrender.com
---
MUV (Moving Underrepresented Voices) Magazine is a Buffalo, NY magazine that connects artists, builds community and spotlights the creatives shaping the city's culture. Jonathan is building its website, where the magazine will publish articles and photography, tell its story, and collect newsletter sign-ups and contact messages.

The front end is a React + Vite single-page app, and the back end is a Wagtail CMS on Django with PostgreSQL. Jonathan chose Wagtail because the people publishing aren't developers: its admin and block editor let them write articles and build photo sets without touching code. Uploaded photos are resized to WebP automatically, stored in Cloudflare R2 and served through Cloudflare's CDN. Every page works on phones and passes an automated accessibility check (axe-core) with no violations.

Technologies: JavaScript, React, CSS, Python, Django, Wagtail, PostgreSQL and Cloudflare.

Upcoming work: launching the site and API in production at muv-magazine.com, connecting an email provider for newsletter confirmations and admin password resets, and filling in the magazine directors' details on the About page.

The live site runs on a free host and can take a couple of minutes to wake up. Its source code is in a private repository.
