# Where the two auditors disagreed

Claude wrote the repairs and walked the app with its own tests. Codex wrote separate tests without seeing them, then judged
its own logs and pictures and read the code.

| Journey | Claude said | Codex said | Outcome |
| --- | --- | --- | --- |
| J5, J6 | The reset and confirm pages may say a link is on its way. | That is false when the mail provider refuses it. | Codex was right. The pages say a link was asked for, and what to do if it does not arrive. |
| J3, J5 | The phone dashboard fits the screen. | It slides sideways with a longer name. | Codex was right. The heading wraps, and the test uses a long name. |
| J2 | The claim result page is readable. | The Help Centre link is too faint when no email was sent. | Codex was right. The link is darker. |
| J2 | Flood specialties cannot be kept without a database change. | A flood claim must keep them. | Both are right. It stays open on UNI-4259. |
| J2 | The claim is safe once it is saved. | The search for contractors later writes over the photo links and the flood answers. | Codex was right. Only the claim form writes that column now. |
| J2 | Photos are kept. | Two batches chosen quickly can lose one, and Submit does not wait. | Codex was right. The first repair still lost one: the new test caught it. |
| J3, J4 | Set-up answers are saved or the page says they were not. | Half can be saved, a lost reply is called "not saved", and a reply with no saved record is accepted. | Codex was right. One shared rule now decides, on all four screens that save them. |
| J2 | A refused browser store does no harm. | It sends the owner back to step one. | Codex was right. The answers are kept in the open page. |
| All | A fault while saving means nothing was saved. | The record may be stored and only the database's answer lost. | Codex was right. Every form now looks for the record before it says anything. |
| J2 | A claim sent twice is saved once. | Two sends at the same moment queue two searches, or call a saved claim lost. | Codex was right. The database now settles both. |
| J3, J4 | A lost sign-up answer is safe to repeat. | It can open blank questions over an older account. | Codex was right. An older account goes to its own dashboard. |
| J4 | The contractor settings link works. | It opens the client's questions, and a failed read shows a blank set-up. | Codex was right. The page is now the contractor form, filled from the saved answers. |
| J4 | The contractor dashboard shows the person's own figures. | A new account shows growth percentages that nobody measured. | Codex was right. They are gone. |
| J2, J4 | Work kept in a tab is safe for the person using it. | The next person to sign in could see an unfinished claim, or save the last person's answers as their own. | Codex was right. Answers and claims now belong to one account. |
| J2 | The claim's owner is whoever used the tab last. | Every such guess loses one person's claim or shows it to another. | Codex was right. Nothing is stored until the page knows who is signed in. |
| J2 | A reply that comes after the person left the page can be ignored. | Then a saved claim stays in the tab for the next person. | Codex was right. The kept claim is compared with the one that was sent: the same claim is cleared, a changed one stays. |
| J2 | A late reply can take the person to the confirmation. | Not when they are writing something on another page, or somebody else has signed in. | Codex was right. They stay where they are, and only the person who sent the claim sees its receipt. |
| J3, J4 | A set-up record with one good answer in it can be shown. | Half a record would be saved over the real answers. | Codex was right. Only a whole record is read. |
| J3 | A repeated sign-up may say "Account created!". | Not when it only opened an older account. | Codex was right. It says "You are signed in". |
| J2, J4 | An unfinished claim is safe because it carries its owner's name. | A late or missing answer about who is signed in can still remove it or show it. | Codex was right. Each person's claim has a place of its own in the tab, and a change of account deletes nothing. |
| J4 | The last set-up step is safe to use. | Its checkout button leaves the page with the answers unsaved. | Codex was right. The purchase is offered on the training page only. |

Codex was right, or partly right, in every row. Its strongest finds came from reading what happens after the page says yes.
