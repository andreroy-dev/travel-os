# AI chat history
> Past companion chats are kept per trip, so you can reopen, continue, delete or start a new one.

## What it does (for users)
- A **Chat history** button in the Companion header opens a sheet listing your chats for the trip you are looking at, newest first, each with its title (your first question, shortened) and how long ago it was updated.
- Tap a chat to reopen it exactly as it was, including the activity cards and any proposal under each reply. Tap the bin to delete it. **New chat** starts a fresh one.
- When a trip's dates are changed and its itinerary is cleared, that trip's open chats are closed. A closed chat shows a lock and "Closed · trip dates changed". It can be read but not continued: a note under it says so and offers a new chat, and the message box is hidden.
- Chats are private to the person who had them.

## How it works
1. Each chat is a `conversations` row with a `title` (set from the first question, up to 60 characters, longer ones cut with "..."), `updated_at` (bumped on every question), and `closed_at` plus `closed_reason` when closed.
2. `/ai/chat` only continues a chat that is open and belongs to the same trip. A closed chat, or one for another trip, is not continued: the question starts a fresh chat instead.
3. The model sees only the last 12 messages (`HISTORY_TURNS`) of the open chat being continued, never other chats, so closed or old chats cannot feed it stale dates. The trip context is rebuilt on every question (see [AI Companion](ai-companion.md)).
4. Each assistant message stores a `payload` (activity cards and any proposal) so history reopens as it was.
5. `GET /ai/conversations?travel_space_id=` lists the caller's chats for one trip (the caller must be a viewer of it), or the general ones without a trip; chats without a title (no question asked) are left out. `GET /ai/conversations/{id}` returns one chat with its messages; `DELETE /ai/conversations/{id}` deletes it and its messages (204). Another person's chat gives 404 "Conversation not found.".
6. Closing happens in `services/date_reset.py` when dates change on a trip with an itinerary; `closed_reason` is `dates_changed`. See [Travel Spaces](travel-spaces.md).

## Screens and components
- `apps/mobile/components/companion/CompanionChat.tsx`: opens the history sheet, loads a chat, shows the closed note and hides the composer for a closed chat.
- `apps/mobile/components/companion/Chat.tsx`: `HistorySheet` ("Chats · <trip>", New chat, delete, lock icon for closed chats) and `ClosedNote`, plus the header Chat history button.

## API
| Method | Path | Purpose | Who may call |
|---|---|---|---|
| GET | `/ai/conversations` | List the caller's chats for a trip | Signed-in user (trip viewer) |
| GET | `/ai/conversations/{id}` | One chat with messages, cards and proposals | Its owner |
| DELETE | `/ai/conversations/{id}` | Delete a chat | Its owner |

## Data
`conversations` gained `title`, `updated_at`, `closed_at`, `closed_reason` and an index on `travel_space_id`; `conversation_messages` gained `payload` (JSON). Migration `d5e9f3a7b2c8`. See [Data model](../data-model.md).

## Settings
None.

## Tests
`apps/api/tests/test_date_reset_and_chat_history.py`: list, detail and delete with ownership 404s; a chat closed by a date reset or from another trip starts a new conversation and the old one stays readable; message order is stable.

## History
- 2026-12-21 (PENDING) Chat history added: titled chats per trip, history sheet, read-only closed chats.

## Related
[AI Companion](ai-companion.md), [Travel Spaces](travel-spaces.md), [Itinerary and stay gaps](itinerary-and-stay-gaps.md)

*Last reviewed: 2026-12-21 · PENDING.*
