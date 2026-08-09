# NOTICE

This project fetches data from third-party UK property portals (Rightmove, Zoopla,
OnTheMarket) and from UK open government datasets.

## Open government data
Land Registry Price Paid Data, EPC certificates, crime, flood, schools, planning and
broadband data are published under the **Open Government Licence** and are free to use
and redistribute with attribution. The hosted enrichment database contains only this
open data.

## Portal data
The portals' terms prohibit automated access, and UK database right (Copyright and
Rights in Databases Regulations 1997) protects their listing databases. This software
is provided for **personal, private use**. Anyone running it — particularly the hosted
tier — does so at their own risk and is responsible for their own compliance. The
hosted deployment is intended to be **private and access-locked**, not a public service,
and must not redistribute scraped listing data.

Operators should keep request volumes low (the built-in caching and politeness defaults
do this), identify themselves via the User-Agent contact string, and honour each site's
signals. This project does not ship CAPTCHA-solving or fingerprint-spoofing code.
