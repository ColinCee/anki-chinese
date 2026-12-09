# Example sentences

Every Chinese card has one example sentence. It is the only place the card shows the character at work, so it should be something a learner would say or hear.

## What a good sentence has

1. **The character in its common word.** Use the most frequent word containing it (HSK 1–4 if one exists): 区 in 地区, 脉 in 人脉, not 脉搏. For a character that is almost only a name or literary, use its one real word, and do not invent a daily scene for it.
2. **Something said this week.** Food, shopping, transport, work, messaging, plans, health, money, small talk with friends and colleagues. Not ages for numbers (我今年九岁了), not scenery or objects described for their own sake (公园里有一个小沼泽).
3. **Natural spoken mainland Mandarin.** What a native speaker says aloud, with the particles they would use (吧, 呢, 了, 啊) and colloquial choices (两斤, not 二斤).
4. **A chunk worth stealing.** A collocation, measure word or pattern you can reuse: 保持联系, 帮我看一下, 来得及吗.
5. **Readable.** 6–14 characters; besides the target, at most one character not yet studied.
6. **A faithful, natural English line.**
7. **A two-line exchange where the character lives in conversation.** Replies, reactions, particles and greetings (算了, 怎么了, 没关系, 吧, 呢) are written as one line with the turns joined by `——`: 你还去吗？——算了，不去了。 Keep these to about one card in eight. `audio` voices the two turns with two Mandarin speakers separated by a short pause.

## What the set must have

Good sentences still bore when they all sound alike. Across the deck:

- No sentence appears twice, and no two differ by a word or two (今天天气真的很好 / 今天天气真的很热).
- No three-character opening starts more than 1% of sentences.
- At most a third start with 我.
- A mix of kinds: questions, requests, replies, negatives, plans, complaints, spoken to friends, colleagues, shop staff and family.

[`tests/deck/test_sentences.py`](../tests/deck/test_sentences.py) enforces the set rules, that each sentence contains its character, and that its pinyin matches one of the card's listed readings (update the card's `pinyin`/`meaning` when a more common spoken reading is chosen). Rules 1–7 need judgment: when writing sentences, write a batch together, not card by card, so each is chosen against the rest.

## Changing sentences

Change a sentence with `uv run anki chinese card set <hanzi> --sentence … --sentence-pinyin … --sentence-english …`. The card loses its sentence audio until `audio` generates the new clip (MiniMax, paid); `audio-clean --apply` then removes the old one.

Sentences for cards not yet unsuspended are rewritten a week at a time, before that week's batch is activated, so audio is only paid for cards that will be studied.
