---
title: This chat guide
section: none
url: https://github.com/jontabiendo/portfolio-guide
repo: portfolio-guide
---
The chat guide on this page is one of Jonathan's projects. A Cloudflare Worker keeps the Anthropic API key off the page, ranks passages from his project write-ups and public GitHub READMEs (retrieval-augmented generation with bge-small-en-v1.5 embeddings), and asks Claude Haiku 5.5 to answer only from them. The model also picks one place on the page from a fixed list, and the fox guide takes the visitor there. Tests and evals run in GitHub Actions on every pull request. Visitors can turn the guide off with the on/off button, and the page remembers their choice.
