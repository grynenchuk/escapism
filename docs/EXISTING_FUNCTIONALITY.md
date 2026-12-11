# Existing functionality and its place in the new platform

Read from code and SQL, not by using the live site. Nothing in `dist/` or `supabase/` has been changed or removed, and
**nothing below has been built yet**: the right-hand columns are the plan.

## Screens today

A guest can read posts, events, contests, books and articles. Signed-in sections, by their `?section=` names: home,
feed, discover, works, articles, myarticles, allarticles, shelf, profile, friends, messages, notifications,
mycommunities, allcommunities, contests, allcontests, judging, duels, allduels, allevents, mafia, consultants,
achievements, shop, referral, settings, support, install, admin. The writer's-life simulator and the notebook are
separate modes. `about.html`, `privacy.html` and `terms.html` are static pages.

## Literary core: in scope

| Feature | Legacy storage | Planned |
| --- | --- | --- |
| Google sign-in | `auth.users`, `auth.identities` | Google sign-in, plus email and password |
| Profile (анкета), visibility, city, directions | `esc_public_profiles` | `profiles` |
| Short link to an author | `esc_share_links` | `profiles.slug`, `/authors/:slug` |
| Posts: poetry, prose, general | `esc_public_posts` | `works`, format `post` |
| Articles | `esc_literary_articles` | `works` with format `article` |
| Books and chapters | `esc_author_books`, `esc_book_chapters` | `works` with format `book`, `chapters` |
| Directions, genres, tags | constraints + `literary-taxonomy.js` | `categories`, `tags`, editable in admin |
| Likes | `esc_post_likes` | `likes` |
| Saves (полиця) | `esc_post_saves`, `esc_article_saves`, `esc_book_saves` | `bookmarks`, plus collections |
| Comments, replies, quotes, soft delete | `esc_post_feedback`, `esc_feedback_replies`, `esc_article_comments` | `comments` |
| Comment likes | `esc_feedback_likes` | `comment_likes` |
| Comment blocklist | `esc_comment_blocks` | `comment_blocks` |
| Follow an author | `esc_author_follows` | `follows` |
| Reading position | `esc_book_reading_progress` | `reading_progress` |
| Reading fonts (Literata, Lora, Neucha, IBM Plex Mono) | client | Reader settings, same four fonts |
| Sessions list, account deletion | Supabase Auth, Edge Function | Settings |
| Legal consent records | `esc_legal_consents` | `legal_consents` |
| Admin statistics | `esc_admin_activity_stats` | Admin dashboard |

### Rules to preserve

- Publishing requires a public profile. Opening a public profile grants the author role.
- A work is visible only while its author's profile is public.
- Comments are signed: writing one requires a public profile.
- Authors may delete their own work at any time; the terms of use promise it.
- Deleted comments keep their place in the thread; text and quote are cleared.
- Book reading positions resolve by newest timestamp, so an old device cannot overwrite a newer position.

### Rule that changes

Authors publish instantly today. The requirements introduce editorial review and allow direct publishing only to
authors who are explicitly authorized. Authors who already have published works keep instant publishing. The full rules
are in the [roadmap](IMPLEMENTATION_ROADMAP.md#who-may-publish-without-review).

## Outside the new requirements

| Feature | Main tables | Note |
| --- | --- | --- |
| Direct messages, group chat, shared chat, pins, reactions, typing | `esc_direct_messages`, `esc_group_chat_*`, `esc_shared_chat` | Private data; needs realtime delivery |
| Literary communities, walls, invitations | `esc_literary_communities`, `esc_lit_*` | Best first candidate after launch |
| Events, reminders, automatic event import | `esc_public_events`, `esc_literary_event_*` | Independent, easy to port |
| Contests: rounds, judges, knockouts | `esc_contest_*`, `esc_knockout_*` | The largest rule set in the project |
| Duels and monthly prizes | `esc_duel*` | Depends on sparks |
| Sparks, shop, roulette, gifts, referrals, premium, promotion, auction | `esc_spark_*`, `esc_premium_*`, `esc_badge_*`, `esc_author_auction_*` | Holds users' balances. Must be ported with a ledger reconciliation |
| Mafia game | `esc_lit_mafia_*` | Self-contained |
| Achievements, writing goals and sessions | `esc_achievement_*`, `esc_writing_*` | |
| Manuscript characters, links, outline | `esc_book_characters`, `esc_book_outline_nodes` | Author tool |
| Forum, friendships, reposts, poetic discovery | `esc_forum_*`, `esc_friendships`, `esc_reposts` | |
| Professional offers (консультанти) | `esc_professional_offers` | |
| Web push, PWA install guide | `esc_push_*`, `push-sw.js` | In-app and email notifications are planned; push is not |
| Writer's-life simulator, notebook | `author_state` | No table definition in the repository |
| PostHog analytics | Edge Function | The new platform counts its own views |

**Replacing the live site with only the literary core would take these features away from users.** Each needs a
decision before cutover: decision 1 in the [roadmap](IMPLEMENTATION_ROADMAP.md#decisions).
