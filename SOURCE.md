# Deploying the website

https://exhibitlang.com is a NeuralColumn site. Its ID is in `neuralcolumn-source.json`, and only its owner can
deploy it. This file is for the owner.

```sh
npm run deploy:draft    # builds and uploads a draft, which only the owner can see
npm run deploy          # builds and publishes
```

Look at the site before deploying to it. If there is a draft that you didn't make, leave it alone. Add
`-- --if-revision N` with the newest revision to make sure that nobody else has deployed in the meantime.

## The source snapshot

Each revision of the site has the source that it was built from in `/_source/`, so that a revision can be
restored without this repository. `tools/package-source.py` makes the snapshot at the end of the build. It copies
the files listed in `neuralcolumn-source.json`, and it stops if it finds something that looks like a credential.
New files at the top of the repository have to be added to that list.

To restore a revision, download `/_source/project.tar.gz`, compare its SHA-256 with the one in
`/_source/manifest.json`, unpack it into an empty folder and run `npm ci`.
