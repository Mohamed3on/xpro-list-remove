(() => {
  const BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  const QID = {
    COMBINED_LISTS: 'nMnGz4LNdB660Pr6s3jyBQ',
    USER_BY_SCREEN_NAME: 'NimuplG1OB7Fd2btCLdBOw',
    LIST_OWNERSHIPS: 'BBLgNbbUu6HXAX11lV_1Qw',
    LIST_ADD_MEMBER: 'vWPi0CTMoPFsjsL6W4IynQ',
    LIST_REMOVE_MEMBER: 'cAGvZIu7SW0YlLYynz3VYA',
  };
  const FEATURES = {
    rweb_video_screen_enabled: false, profile_label_improvements_pcf_label_in_post_enabled: true,
    responsive_web_graphql_timeline_navigation_enabled: true, responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
    creator_subscriptions_tweet_preview_api_enabled: true, communities_web_enable_tweet_community_results_fetch: true,
    c9s_tweet_anatomy_moderator_badge_enabled: true, articles_preview_enabled: true,
    responsive_web_edit_tweet_api_enabled: true, graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
    view_counts_everywhere_api_enabled: true, longform_notetweets_consumption_enabled: true,
    responsive_web_twitter_article_tweet_consumption_enabled: true, responsive_web_grok_analyze_post_followups_enabled: true,
    responsive_web_grok_share_attachment_enabled: true, responsive_web_grok_annotations_enabled: true,
    responsive_web_grok_image_annotation_enabled: true, freedom_of_speech_not_reach_fetch_enabled: true,
    standardized_nudges_misinfo: true, tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
    longform_notetweets_rich_text_read_enabled: true, longform_notetweets_inline_media_enabled: true,
    responsive_web_enhance_cards_enabled: false, hidden_profile_likes_enabled: true, verified_phone_label_enabled: false,
    responsive_web_twitter_article_notes_tab_enabled: true, subscriptions_verification_info_verified_since_enabled: true,
    subscriptions_verification_info_is_identity_verified_enabled: true, highlights_tweets_tab_ui_enabled: true,
    responsive_web_graphql_exclude_directive_enabled: true, hidden_profile_subscriptions_enabled: true,
    responsive_web_grok_analysis_button_from_backend: true, tweet_awards_web_tipping_enabled: false,
    responsive_web_grok_show_grok_translated_post: false, responsive_web_jetfuel_frame: true,
    rweb_tipjar_consumption_enabled: false, responsive_web_grok_community_note_auto_translation_is_enabled: false,
    premium_content_api_read_enabled: false, responsive_web_profile_redirect_enabled: false,
    responsive_web_grok_analyze_button_fetch_trends_enabled: false, post_ctas_fetch_enabled: true,
    responsive_web_grok_imagine_annotation_enabled: true, responsive_web_media_download_video_enabled: false,
    tweetypie_unmention_optimization_enabled: true, rweb_video_timestamps_enabled: true,
  };

  const csrf = () => document.cookie.match(/ct0=([^;]+)/)?.[1] || '';
  const myId = () => document.cookie.match(/twid=u%3D(\d+)/)?.[1];
  const hdrs = () => ({
    'authorization': `Bearer ${BEARER}`, 'content-type': 'application/json',
    'x-csrf-token': csrf(), 'x-twitter-active-user': 'yes',
    'x-twitter-auth-type': 'OAuth2Session', 'x-twitter-client-language': 'en',
  });

  const gql = async (qid, op, variables) => {
    const url = new URL(`https://pro.x.com/i/api/graphql/${qid}/${op}`);
    url.searchParams.set('variables', JSON.stringify(variables));
    url.searchParams.set('features', JSON.stringify(FEATURES));
    return (await fetch(url, { headers: hdrs(), credentials: 'include' })).json();
  };

  const gqlPost = (qid, op, variables) =>
    fetch(`https://pro.x.com/i/api/graphql/${qid}/${op}`, {
      method: 'POST', headers: hdrs(), credentials: 'include',
      body: JSON.stringify({ variables, features: FEATURES, queryId: qid }),
    });

  let lists = null, listsByName = null;

  function parseLists(data) {
    const insts = data.data?.viewer?.list_management_timeline?.timeline?.instructions
      || data.data?.user?.result?.timeline?.timeline?.instructions || [];
    lists = [];
    listsByName = {};
    for (const i of insts) {
      if (i.type !== 'TimelineAddEntries') continue;
      for (const e of i.entries) {
        const l = e?.content?.itemContent?.list || e?.content?.itemContent?.list_results?.result;
        if (l?.name) {
          const id = l.id_str || l.rest_id;
          lists.push({ name: l.name, id });
          listsByName[l.name.toLowerCase()] = id;
        }
      }
    }
  }

  const LIST_CACHE_TTL = 1000 * 60 * 60 * 24;
  const listsReady = (async () => {
    const cached = await chrome.storage.local.get('xlrLists');
    if (cached.xlrLists && Date.now() - cached.xlrLists.ts < LIST_CACHE_TTL) {
      lists = cached.xlrLists.lists;
      listsByName = {};
      for (const { name, id } of lists) listsByName[name.toLowerCase()] = id;
      console.log('[XLR] Lists (cached):', listsByName);
      return;
    }
    const data = await gql(QID.COMBINED_LISTS, 'CombinedLists', { userId: myId(), count: 100 });
    parseLists(data);
    chrome.storage.local.set({ xlrLists: { lists, ts: Date.now() } });
    console.log('[XLR] Lists (fetched):', listsByName);
  })();

  let userIds = {};
  const userIdsReady = chrome.storage.local.get('xlrUserIds').then(r => { userIds = r.xlrUserIds || {}; });
  const persistUserIds = () => chrome.storage.local.set({ xlrUserIds: userIds });

  const resolveUser = async (name) => {
    await userIdsReady;
    if (userIds[name]) return userIds[name];
    const d = await gql(QID.USER_BY_SCREEN_NAME, 'UserByScreenName', { screen_name: name });
    const id = d?.data?.user?.result?.rest_id;
    if (id) { userIds[name] = id; persistUserIds(); }
    return id;
  };

  const membershipCache = {};
  const membershipInflight = {};

  async function fetchMembership(username) {
    if (membershipCache[username]) return membershipCache[username];
    if (membershipInflight[username]) return membershipInflight[username];
    membershipInflight[username] = (async () => {
      try {
        const userId = await resolveUser(username);
        if (!userId) return new Set();
        const data = await gql(QID.LIST_OWNERSHIPS, 'ListOwnerships', {
          userId: myId(), isListMemberTargetUserId: userId, count: 100, includePromotedContent: false,
        });
        const memberOf = new Set();
        for (const inst of data?.data?.user?.result?.timeline?.timeline?.instructions || []) {
          if (inst.type !== 'TimelineAddEntries') continue;
          for (const entry of inst.entries) {
            const l = entry?.content?.itemContent?.list;
            if (l?.is_member) memberOf.add(l.id_str || l.rest_id);
          }
        }
        return (membershipCache[username] = memberOf);
      } finally {
        delete membershipInflight[username];
      }
    })();
    return membershipInflight[username];
  }

  function updateMembership(username, listId, added) {
    const cache = membershipCache[username];
    if (cache) { added ? cache.add(listId) : cache.delete(listId); }
  }

  const getUsername = (article) =>
    article.querySelector('[data-testid^="UserAvatar-Container-"]')
      ?.getAttribute('data-testid')?.replace('UserAvatar-Container-', '');

  const columnListIds = new WeakMap();
  function getListId(article) {
    let col = article;
    while (col && !col.querySelector('[aria-label^="Reorder column"]')) col = col.parentElement;
    if (!col) return null;
    if (columnListIds.has(col)) return columnListIds.get(col);
    let id = null;
    const h2 = col.querySelector('h2');
    if (h2?.textContent.includes('List')) {
      const h1 = col.querySelector('h1[aria-label^="Column - "]');
      if (h1) id = listsByName?.[h1.textContent.trim().toLowerCase()] || null;
    }
    columnListIds.set(col, id);
    return id;
  }

  // Mark list columns with data attribute so CSS :has() can hide retweets instantly
  function markListColumns() {
    document.querySelectorAll('[aria-label^="Reorder column"]').forEach(btn => {
      let col = btn;
      while (col && !col.querySelector('h2')) col = col.parentElement;
      if (!col || col.hasAttribute('data-xlr-list')) return;
      const h2 = col.querySelector('h2');
      if (h2?.textContent.includes('List')) col.setAttribute('data-xlr-list', '');
    });
  }

  const mkSvg = (d) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '18');
    svg.setAttribute('height', '18'); svg.setAttribute('fill', 'currentColor');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d); svg.appendChild(path); return svg;
  };
  const removeSvg = mkSvg('M10 4c-1.105 0-2 .9-2 2s.895 2 2 2 2-.9 2-2-.895-2-2-2zM6 6c0-2.21 1.791-4 4-4s4 1.79 4 4-1.791 4-4 4-4-1.79-4-4zm13 4v3h-2v-3h-3V8h3V5h2v3h3v2h-3zM3.651 19.113C4.414 16.742 7.005 15 10 15c.395 0 .783.028 1.162.082l-1.67 1.67c-.55.549-.95 1.238-1.142 1.999L4 18.752V19h5.275l.622 2H4c-.553 0-1.163-.448-1.261-.996-.066-.372-.002-.594.26-1.075l.652-.816zm13.627-1.835l1.414-1.414 1.591 1.591 1.591-1.591 1.414 1.414-1.591 1.591 1.591 1.591-1.414 1.414-1.591-1.591-1.591 1.591-1.414-1.414 1.591-1.591-1.591-1.591z');
  const checkSvg = mkSvg('M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z');
  const addListSvg = mkSvg('M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z');

  // Single shared popover element — reused across all buttons
  let popover = document.createElement('div');
  popover.className = 'xlr-popover';
  popover.setAttribute('popover', 'auto');
  document.body.appendChild(popover);

  let popoverAnchor = null; // the addBtn that opened it

  function setItemState(item, name, isMember) {
    item.classList.toggle('xlr-dropdown-done', isMember);
    item.textContent = isMember ? `\u2713 ${name}` : name;
  }

  function renderItem(name, id, username) {
    const item = document.createElement('button');
    item.className = 'xlr-dropdown-item';
    item.textContent = name;

    item.onclick = async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      if (item.classList.contains('xlr-inflight')) return;

      const removing = item.classList.contains('xlr-dropdown-done');
      item.classList.add('xlr-inflight');
      setItemState(item, name, !removing);

      const userId = await resolveUser(username);
      const r = removing
        ? await gqlPost(QID.LIST_REMOVE_MEMBER, 'ListRemoveMember', { listId: id, userId })
        : await gqlPost(QID.LIST_ADD_MEMBER, 'ListAddMember', { listId: id, userId });

      item.classList.remove('xlr-inflight');
      if (r.ok) {
        updateMembership(username, id, !removing);
      } else {
        setItemState(item, name, removing);
      }
    };

    return item;
  }

  async function showPopover(addBtn, username) {
    // Toggle off if same button
    if (popoverAnchor === addBtn && popover.matches(':popover-open')) {
      popover.hidePopover();
      return;
    }
    popoverAnchor = addBtn;

    // Build items
    popover.replaceChildren();
    const items = lists.map(({ name, id }) => {
      const item = renderItem(name, id, username);
      popover.appendChild(item);
      return item;
    });

    // Position near button, show popover
    const rect = addBtn.getBoundingClientRect();
    popover.style.position = 'fixed';
    popover.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
    popover.style.right = (window.innerWidth - rect.right) + 'px';
    popover.style.top = 'auto';
    popover.style.left = 'auto';
    popover.showPopover();

    // Update with membership data (may be instant from cache/prefetch)
    const memberOf = await fetchMembership(username);
    items.forEach((item, i) => setItemState(item, lists[i].name, memberOf.has(lists[i].id)));
  }

  const seen = new WeakSet();

  function process(article) {
    if (seen.has(article) || !lists) return;
    seen.add(article);

    const actionBar = article.querySelector('[role="group"]');
    if (!actionBar) return;
    const username = getUsername(article);
    if (!username) return;

    const shareBtn = actionBar.querySelector('[aria-label="Share post"]');
    if (shareBtn) {
      const shareWrapper = shareBtn.closest('div[style*="inline-grid"]');
      if (shareWrapper) shareWrapper.style.display = 'none';

      const addWrapper = document.createElement('div');
      addWrapper.style.cssText = 'position:relative; display:inline-flex; align-items:center;';

      const addBtn = document.createElement('button');
      addBtn.className = 'xlr-add-btn';
      addBtn.title = 'Add to list';
      addBtn.appendChild(addListSvg.cloneNode(true));
      addBtn.onmouseenter = () => fetchMembership(username);
      addBtn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); showPopover(addBtn, username); };

      addWrapper.appendChild(addBtn);
      actionBar.appendChild(addWrapper);
    }

    const listId = getListId(article);
    if (listId) {
      // Hide retweets in list columns
      if (article.querySelector('[data-testid="socialContext"]')) {
        const cell = article.closest('[data-testid="cellInnerDiv"]');
        if (cell) cell.style.display = 'none';
        return;
      }

      const btn = document.createElement('button');
      btn.className = 'xlr-remove-btn';
      btn.title = 'Remove from list';
      btn.appendChild(removeSvg.cloneNode(true));

      btn.onclick = async (e) => {
        e.preventDefault(); e.stopPropagation();
        if (btn.classList.contains('xlr-removing')) return;
        btn.classList.add('xlr-removing');
        const userId = await resolveUser(username);
        if (!userId) { btn.classList.remove('xlr-removing'); return; }
        const r = await gqlPost(QID.LIST_REMOVE_MEMBER, 'ListRemoveMember', { listId, userId });
        if (r.ok) {
          btn.classList.add('xlr-done');
          btn.replaceChildren(checkSvg.cloneNode(true));
          btn.title = `Removed @${username}`;
          article.style.transition = 'opacity .4s';
          article.style.opacity = '0.3';
          updateMembership(username, listId, false);
        }
        btn.classList.remove('xlr-removing');
      };

      actionBar.appendChild(btn);
    }
  }

  let scanQueued = false;
  const scan = () => {
    markListColumns();
    document.querySelectorAll('article[data-testid="tweet"]').forEach(process);
    scanQueued = false;
  };

  const observer = new MutationObserver(() => {
    if (!scanQueued) { scanQueued = true; requestAnimationFrame(scan); }
  });

  observer.observe(document.body, { childList: true, subtree: true });
  listsReady.then(scan);
})();
