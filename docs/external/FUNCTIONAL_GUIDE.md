# Clubhouse: functional guide

For anybody outside the team who wants to know what the app does. How it is built: [TECHNICAL_OVERVIEW.md](TECHNICAL_OVERVIEW.md).

## What Clubhouse is and who uses it

Clubhouse is a web app where a group of friends plays fantasy sports together. A group makes its own private Clubhouse and invites people with a link or a code. Inside it they play football leagues, predict Formula 1 races and tennis tournaments, bet virtual coins against each other, and talk about it in one chat.

Everything happens between people who know each other. There are no public leagues, and only members see what is in a Clubhouse. One person can be in several Clubhouses.

![A Clubhouse with its members, and its daily newspaper. All names and scores in the pictures are made up](images/clubhouse.png)

| Game | What you do | A season is |
|---|---|---|
| Football | Own a team of 15 real players and score with what they do in real matches | One tournament, such as the Champions League |
| Formula 1 | Predict each race, and the champions | One year |
| Tennis | Pick seven players for each big tournament | One year |

The app works in the browser of a phone or a computer. It is in English; the daily newspaper is written in Portuguese.

## Getting started

1. Make an account with an email address and a password, or open the invitation of a friend.
2. Make a Clubhouse, or join one with its code. An invite link fills in the code.
3. Join a league in it, or start one. Every league belongs to one Clubhouse.
4. The Home page then shows what to do next: a team to finish, picks to make, a bet to answer.

A new account gets 500 coins to bet with. They have no money value.

## Fantasy football

You own 15 real players, 11 of them start, and they score points for what they do in real matches. The manager with the most points at the end wins the league.

![A football league, and the eleven players on the pitch](images/football.png)

**The team.** Two goalkeepers, five defenders, five midfielders and three forwards, for 100 million at most, with no more than three from one club. In a cup that limit rises when few clubs are left. One starter is captain and counts twice.

**A round.** The market closes when the first match of the round starts and opens again 8 hours after the start of the last one. During the round, a starter is locked once their own match has started. A bench player comes in by themselves for a starter who did not play. About three hours after the last kick-off the round is settled, and its points do not change any more.

**Points.** The main ones:

| What a player does | Goalkeeper | Defender | Midfielder | Forward |
|---|---|---|---|---|
| Plays; 60 minutes or more | 1; 2 | 1; 2 | 1; 2 | 1; 2 |
| Scores a goal | 8 | 6 | 5 | 4 |
| Gives an assist | 3 | 3 | 3 | 3 |
| Clean sheet | 4 | 4 | 1 | 0 |

A penalty goal gives 3. Saves, tackles, key passes and shots on target give parts of a point. A yellow card costs 1, a red card 3, an own goal 2 and a missed penalty 2. Goalkeepers and defenders lose half a point for each goal after the first one conceded.

**Two kinds of league.**

| | Classic | Draft |
|---|---|---|
| Who can own a player | Everybody in the league | One manager only |
| How you get the first team | Buy it in the market | Rank the players you want; the draft shares them out in turns |
| Changes during the season | 6 free transfers a round, then 4 points each | A new wishlist draft between rounds, trades and auctions |

**Extras.** Three chips, each once per tournament: Triple Captain, Max Cap (the best scorer of the team counts as captain) and Joker (one player you do not own, for one round). A league can also play weekly duels, and its admin can ask questions that pay points or transfer budget.

## Formula 1 and tennis

Both are prediction games: no team to buy, picks before each event, one table for the season.

![Picking the winner of a race, and a tennis tournament waiting for picks](images/predictions.png)

**Formula 1.** For each race you pick the podium, a driver who does not finish, the team with the most points, and the answer to a special question. Picks close five minutes before the race.

| Right answer | Points |
|---|---|
| Winner, second, third | 10, 8, 6 |
| Podium driver in another place | 3 |
| Driver who does not finish, best team, special question | 5 each |
| Everything right | 3 more |
| Driver or team champion of the year | 200 |
| Any other season question | 100 |

**Tennis.** For each Grand Slam and Masters tournament in the calendar you pick seven players from four groups, from favourites to outsiders. A player gives 2, 3, 4 or 6 points for each round won: the bigger the outsider, the more. At the quarter-finals you choose a captain who counts twice. Four cards per season give a bonus at the right moment. The season ends with the ATP Finals, where you predict the matches. The Grand Slams, your best four Masters and the ATP Finals count for the total.

Picks of others stay hidden until picks are closed. Each season has a league of its own; when one is over, its maker starts the next with one button.

## Bets and coins

Members of a Clubhouse can bet virtual coins against each other on anything.

![Making a new bet, and a bet waiting for an answer](images/bets.png)

1. Somebody writes one sentence, such as "Is Dan late on Sunday?", and puts it on the table with one button. Filled in already: for everybody, yes or no, 50 coins, open for 24 hours.
2. The others tap an answer and are in. Their coins are set aside.
3. When it closes, everybody sees the answers.
4. When it is over, the person who made the bet says how it ended. The others agree or object.
5. Whoever was right shares the whole pot, as soon as everybody agrees or after a day without objections.

**What can be changed.** A bet can be for some friends or only one, with answers of your own or answers that everybody types, for 10 to 500 coins, and until the next kick-off or any other time. It can also be for no coins at all, just to be right. Whoever made the bet can change it until the first friend is in. An answer can be changed until the bet closes.

**By link.** A bet can be sent as a link, in WhatsApp for example. The chat shows the question and its answers as a picture, with the coins and the closing time in the message. Somebody new taps an answer, makes an account, and is in the Clubhouse and in the bet.

**The ending as a picture.** When a bet has paid, the app asks whether to tell the group. It makes a picture with what the bet was, how it ended and who was right, and the phone's own menu sends it to a chat. There are never coins on it, and nothing is sent by itself. The settled bets have the same button, and so does every finished round of a football league, with everybody's points.

![A result before it is sent, and a bet and a result as friends see them in their own chat](images/sharing.png)

**Who scores most.** One tap puts it on the table for the next round of a football league, one tap joins it. Everybody plays with the team they have in that league. It closes when the round starts. While the round is played the card shows who is ahead, and when the round is settled the app pays the highest score by itself. Level at the top: they share. Nobody gives the result. The league admin's limits for duels count here too, and nothing in the league changes.

**One against one.** Two friends can also bet on who of them scores more in a round. That pays by itself too.

If people disagree, the owner of the Clubhouse decides, but never about a bet they are in themselves. If nobody decides or no result comes, everybody gets their coins back.

**Coins are not money.** They cannot be bought, sold or paid out. Buying coins has been prepared in the code, but it is switched off and no payment company is connected.

## The Room, the newspaper, trophies and notices

- **The Room** is the chat of a Clubhouse. New bets, results and members appear in the same stream.
- **O Jornal** is a daily newspaper about the group's own leagues, written by AI from the real standings and scores. It appears the morning after matches, and before a new round starts. The sentences are not checked by a person before they appear.
- **Trophies** are given for winning duels, races, tournaments and seasons, and stay in a cabinet.
- **Notices**, behind the bell, say what waits for you and lead to the right place. They are inside the app; there are no messages on the lock screen of the phone.

## Who can do what

| | Member | League admin | Clubhouse owner |
|---|---|---|---|
| Play, bet, talk | Yes | Yes | Yes |
| Change the rules of a league, run its draft, ask league questions | No | Their own league | No |
| Decide a bet people disagree about | No | No | Yes, if not in it |
| Remove a member | No | No | Yes |
| Ask for a new edition of the newspaper | No | No | Yes |

Everybody can download the data the app holds about them, and delete their account.

**What the app does not do**

- No real money: no stakes, prizes or purchases.
- No app in the App Store or Google Play yet.
- No sign-in with Google or Apple yet.
- No public leagues and no way to find strangers.

---

Last Updated: 2027-01-01
