# X Pro List Remove

A Chrome extension for [X Pro](https://pro.x.com) (TweetDeck) that adds list management controls directly to tweets and hides retweets from list columns.

## Features

- **Remove from list** — one-click button on tweets in list columns to remove that user
- **Add to list** — bookmark-style button on all tweets to add/remove users from any of your lists
- **Hide retweets** — automatically hides retweets in list columns so you only see original tweets

## Install

1. Clone this repo
2. Open `chrome://extensions` in Chrome
3. Enable **Developer mode**
4. Click **Load unpacked** and select this folder

## How it works

The extension injects into X Pro and uses Twitter's internal GraphQL API to manage list membership. It adds two buttons to each tweet's action bar:

- A **bookmark icon** that opens a dropdown of your lists (with membership state)
- A **remove icon** (in list columns only) that removes the tweet author from that list

Retweets in list columns are automatically hidden since lists are meant to surface original content from the people you've curated.
