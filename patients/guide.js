/*
 * guide.js: the words of the button "How this works" on the page Patients. OFFICER = on the Base laptop and the full dashboard. SCRIBE = on a Scribe's phone, much shorter.
 * Only words: correct them here, no other file changes.
 *  - Every text stands between two ' signs. Write ’ inside a text, not '. Every text ends with a comma after the second '.
 *  - *Save* with a star on both sides = a button or another word that is on the screen. It must be written exactly as on the screen: checks/guides.py looks for it.
 *  - parts: one for each tab, tab = the short name of the tab in the code. what = one sentence. know = good to know. jobs = the steps, in order.
 *    after = what happens then. wrong = what can go wrong, and how to put it right. net = what needs internet.
 *  - Never a medical suggestion here: a doctor or nurse decides about care.
 */
export const OFFICER = {
  title: 'Patient records on the Base laptop: copying papers, one record, the papers, the numbers for the report, and the setup.',
  parts: [
    {
      tab: 'list', name: 'Patients',
      what: 'Here you find every patient of today, copy papers, and see who is still at a station.',
      know: [
        'Scribes write at their station. What they save shows here by itself.',
        'While a Scribe is writing at a station, only that Scribe adds today’s patients there. You can still open and correct a record.',
        'All times are in 24 hours: 15:05 is 3:05 PM.'
      ],
      jobs: [
        { job: 'Copy a paper', steps: ['Press *Copy a paper*.', 'Choose *Station on the paper* and *Date on the paper*.', 'Type what the paper says. *N/A* is for what is not on it.', 'Vital signs: copy one line of the paper on each line, with its time.', 'Press *Save this paper*.', 'Write the big number beside the patient on the paper.', 'Press *Copy the next paper*, or open the record to add the PCR.'], after: 'No number on a paper means that it is not copied yet.' },
        { job: 'Add a patient who is here now', steps: ['Press *New patient, here now*.', 'Choose the station, and type what you know.', 'Press *Save this patient*, then *Done*.'], after: 'They count as here until somebody writes that they left.' },
        { job: 'Find a patient', steps: ['Type a part of the name, the number or the complaint in the search box.', 'Not there? Change *In care now* to *All patients*, and choose *All stations*.', 'Press the patient to open the record.'] },
        { job: 'Patients left, and nobody wrote it down', steps: ['Press *Several have left*.', 'Tick everyone who is gone.', 'Choose *Just now* or *I don’t know when*. Never guess a time.', 'Press *Save: they left*.'], after: 'A patient that nobody closed is closed by itself after midnight, as “Left, time not noted”. No time is made up.' },
        { job: 'Someone needs to decide: same person?', when: 'Two records look alike. The app never decides this. You do.', steps: ['Press the yellow line with the two numbers.', 'Compare them side by side. Ask the patient or the Scribe if you can.', 'One visit was typed twice: *Same visit, entered twice*.', 'They left and came back: *Same person, came back*.', 'Two people: *Different patients*.'], after: 'Not sure? Press *Decide later*. The line stays.' }
      ],
      wrong: [
        { oops: 'I copied the same paper twice', fix: ['Open one of the two records, and press *Same person as another record?* at the bottom.', 'Choose the other record, then *Same visit, entered twice*.'] },
        { oops: 'It says that a Scribe writes at this station now', fix: ['Give the paper to that Scribe.', 'Their phone doesn’t work? Call them back on the duty map, then press *Save this paper* or *Save this patient* again.'] },
        { oops: 'It says Please check', fix: ['The app shows what looks like a typing mistake. Correct it.', 'It is really so? Press *Save anyway*.'] },
        { oops: 'I typed the wrong person or station', fix: ['Open the record. Every part has *Edit*. For the station: *Move station*.'] }
      ],
      net: ['Everything about patients needs internet: opening, finding and saving.', '*NOT SAVED: no signal.* means exactly that. What you typed stays in the form: press the button again when the signal is back.', 'Don’t close the page before that, and don’t write a number on the paper.']
    },
    {
      tab: 'record', name: 'One patient’s record',
      what: 'Here is everything about one patient, and here you add to it or correct it.',
      know: ['Nothing is ever deleted. A correction keeps the old answer under *History*.', '*Needs review now* only says that a number is outside the limits of the setup. Show it to a doctor or nurse. They decide.'],
      jobs: [
        { job: 'Add vital signs', steps: ['Press *Add vitals*.', 'Check *Time taken*.', 'Fill in what was measured. Leave the rest empty.', 'Press *Save vitals*.'] },
        { job: 'Write what was done', steps: ['Press *Add care given*.', 'Type what was given or done, and who gave it.', 'Press *Save*.'] },
        { job: 'Copy a PCR', steps: ['Find the box with PCR in its name.', 'Press *Copy from the PCR*, or *Edit* if something is there already.', 'Copy only what is on the PCR, then press *Save*.'] },
        { job: 'The patient left', steps: ['Press *End care*.', 'Choose how care ended. For a hospital, type which one.', 'Check the time.', 'Press *End care* at the bottom.'] },
        { job: 'The same patient came back', steps: ['Open the earlier record.', 'Press *Patient came back*.', 'Type the complaint of this time.', 'Press *Save and get the number*.'], after: 'A new visit with its own number. It counts as one person.' },
        { job: 'See if they came on an earlier day', steps: ['In the box *Seen before?*, press *Look in earlier days and years*, then *Look now*.', 'Somebody looks the same? Ask the patient.', 'Press *Same person* or *Not the same*.', 'Same person: *Use the details from last time* fills in what is empty.', 'Ask the patient if it is still right, then press *Asked: all still right*.'], after: 'Each time you press *Look now*, a part of the free reads of the day is used. Use it when you need it.' },
        { job: 'Hand over to another team', steps: ['Press *Handover*.', 'Read it, or press *Copy as text*.'] },
        { job: 'Write a private note', when: 'Only an Admin or the main Incident Commander sees this button, and only they can read the notes.', steps: ['Press *Write a private note*.', 'Write what was seen or said, and what helps.', 'Press *Save the note*.'], after: 'It can’t be changed later.' }
      ],
      wrong: [
        { oops: 'A vital sign is wrong', fix: ['In the table, press the time above it. Correct it and press *Save vitals*.', 'It belongs to somebody else? Press *Entered by mistake*. It stays visible, but does not count.'] },
        { oops: 'Care given is wrong', fix: ['Press *Correct* beside it.'] },
        { oops: 'I ended care, but the patient is still here', fix: ['Press *Closed by mistake*, then *Continue this record*.', 'They left and returned? Then press *Patient came back* instead.'] },
        { oops: 'It says Check: two answers', fix: ['Two people wrote something different. Ask the patient if you can.', 'Press *Choose the right answer*, choose it, then press *Use this answer*.'] },
        { oops: 'Two records were joined, but they are two people', fix: ['Look at the box *Same person, other records*, and press *Undo: separate them again*.'] },
        { oops: 'Two patients have the same number', fix: ['Press *Give this patient a new number*. Write the new number on the paper.'] }
      ],
      net: ['Everything here needs internet. A record that is already on the screen can still be read when the signal goes.']
    },
    {
      tab: 'papers', name: 'Papers',
      what: 'Here you check that every paper is copied, before the papers leave Base for the clinic.',
      know: ['Do this once a day, when no station is writing any more.', 'A patient who was moved counts at the station where they are now.'],
      jobs: [
        { job: 'Check the papers of a day', steps: ['Choose the *Duty day*.', 'Take the papers of one station, and count the patients on them. Count a patient once, also when they are on two papers.', 'Type the number under *Patients on the papers*. It is saved when you go to the next box.', 'A station with no patients: type 0.', 'Do this for every station.'], after: ['*All papers are copied*: they can go to the clinic.', '*Keep the papers at Base*: something is still missing. It says which station.'] },
        { job: 'Find the paper that is not copied', steps: ['Look for a paper with no number written on it.', 'All have a number? Press *See the number* to open the list, and compare.', 'Copy it with *Copy a paper*.', 'Come back here. The page counts again by itself.'] }
      ],
      wrong: [
        { oops: 'It says Count again: the app has more', fix: ['The app has more patients than you counted. Count the papers again.', 'Still fewer? One paper may be copied twice, or a paper is lost. Compare the list with the papers.'] },
        { oops: 'I typed a wrong number', fix: ['Type the right one over it. The newest number counts.'] },
        { oops: 'Some patients have no paper', fix: ['That is all right for patients who were typed while they were there. The page says how many.'] }
      ],
      net: ['Everything here needs internet, also the number you type.']
    },
    {
      tab: 'totals', name: 'Report',
      what: 'Here are the numbers of a day, without names, for the daily report.',
      know: ['The numbers change when a paper is copied later. That is normal.', 'Menu, then *Daily report…* on the duty map gets these numbers too.'],
      jobs: [
        { job: 'Make the report of a day', steps: ['Choose the *Duty day*.', 'Read the first box. Settle what says *To settle:*, for example patients who are still marked as in care.', 'Press *Make the report*.', 'Read it. Add *Remarks* if needed, without names.', 'Press *Make the report* again.', 'Press *Copy as text* or *Print*.'], after: 'Something can’t be settled? The button says *Make it as preliminary*, and the report says so too.' },
        { job: 'Numbers changed after the report', steps: ['The page says *Numbers changed since the last report*, and which ones.', 'Press *Make the report* again, and send the new one.'], after: 'It is marked as a revision. The old one stays.' },
        { job: 'A station used a tally card, not the app', steps: ['Press *Add a paper tally card*.', 'Choose the station, the day and the shift.', 'Copy the numbers. A quiet station: type 0.', 'Press *Save the card*.'] },
        { job: 'Copy the rows for the patient spreadsheet', steps: ['Choose one day.', 'Under *For the patient spreadsheet*, press the button with *Copy* and the number of rows.', 'Paste it in that spreadsheet.'], after: 'These rows have names. Paste them nowhere else.' }
      ],
      wrong: [
        { oops: 'A tally card is wrong', fix: ['Under *Paper tally cards*, press *Open* beside it, correct it, and save.'] },
        { oops: 'Patients are counted twice', fix: ['A station that used the app and a tally card for the same patients: open the card and tick *These sheets are now typed into the app, so don’t count this card*.'] },
        { oops: 'The day is not in the list', fix: ['Only today and days with a record or a tally card are there. Copy the papers first.'] }
      ],
      net: ['Everything here needs internet. Printing a report that is already open does not.']
    },
    {
      tab: 'more', name: 'More',
      what: 'Here you see who is using this page, and you open the setup.',
      jobs: [
        { job: 'Change who is using it', steps: ['Press *Change person or station*.', 'Choose the name and the station.', 'Keep *This is the Base laptop* ticked. Without it, the tab Papers is gone.', 'Press *Save*.'] },
        { job: 'Change the questions or the lists', steps: ['Press *Open the setup*.', 'Press *How this works* there: it has its own guide.'] }
      ],
      wrong: [
        { oops: 'The tab Papers is gone', fix: ['Press *Change person or station*, tick *This is the Base laptop*, then press *Save*.', 'Or press *Back to the duty map*, and open Patients again.'] }
      ],
      net: ['Nothing about a patient is kept on this laptop. So without internet there is nothing to show after you close the page.']
    },
    {
      tab: 'setup', name: 'Setup',
      what: 'Here you change the questions, vital signs, lists and the report, for everyone.',
      know: ['Do this before a duty day, not during one.', 'Nothing changes for the others until you press *Use it from now on*.', 'Limits for vital signs are only for a doctor of the group to decide.'],
      jobs: [
        { job: 'Change or add a question', steps: ['Open the part where it belongs.', 'Press *Edit* beside the question, or *Add a question*.', 'Change it, then press *Save the change*.', 'Press *Check and use* at the top.', 'Read the list of changes, then press *Use it from now on*.'], after: 'A Scribe’s phone gets it when the page is opened again.' },
        { job: 'Stop asking something', steps: ['Press *Edit* beside the question.', 'Tick *Turned off*, then press *Save the change*.', 'Press *Check and use*, then *Use it from now on*.'], after: 'Old records still show the answer. Nothing is deleted.' },
        { job: 'Change a limit for vital signs', steps: ['Let a doctor of the group decide it first.', 'Open *Marks “Needs review now”*, and press *Edit* beside the mark.', 'Change it, then press *Save the change*.', 'Press *Write who checked them*, and type the doctor’s name.', 'Press *Check and use*, then *Use it from now on*.'] }
      ],
      wrong: [
        { oops: 'I don’t want my changes', fix: ['Not in use yet: press *Throw away*.'] },
        { oops: 'The new setup is wrong, and it is in use already', fix: ['Open *Ready-made, copy and older setups*.', 'Press *Use again* beside the older one.', 'Press *Check and use*, then *Use it from now on*.'] },
        { oops: 'It says Not ready yet', fix: ['Something is missing or doesn’t fit. The page says what. Correct it, then press *Check and use* again.'] }
      ],
      net: ['Everything here needs internet. Changes that are not in use yet are lost when you close the dashboard.']
    }
  ]
};

export const SCRIBE = {
  title: 'For the Scribe at a station.',
  parts: [
    {
      tab: 'station', name: 'Your station',
      what: 'Here you write down every patient who comes to your station, and when they leave.',
      know: ['Your station comes from Base. You can’t choose it here.', 'Care comes first. You can add things later.', 'Times are in 24 hours: 15:05 is 3:05 PM.', 'Show this page to nobody who is not on the team.'],
      jobs: [
        { job: 'A patient comes in', steps: ['Press *New patient, here now*.', 'Ask and type: name, age, sex, complaint. *N/A* if you can’t know it.', 'Type the vital signs that were measured.', 'Press *Save this patient*.', 'You see a number. Press *Done*.'], after: 'They are now under “Here now”.' },
        { job: 'The patient can’t speak, or nobody knows them', steps: ['Press *Can’t give details*. It is saved at once with a number.', 'Add what helps to know them: clothing, where they were found, who brought them.', 'Press *Save*.', 'Later, when a person is sure who it is: press *Add details*.'] },
        { job: 'More vital signs', steps: ['Press the patient’s number.', 'Press *Add vital signs*.', 'Type them with the time, then press *Save*.'] },
        { job: 'The patient leaves', steps: ['Press *Patient left*.', 'Check the time, and choose where they went.', 'Press *Save: patient left*.'], after: 'Many left at once? Press *Several have left*, and tick them.' },
        { job: 'It asks: Still here?', steps: ['Look if the patient is still there.', 'Yes: press *Still here*.', 'No: press *Left now* or *Left earlier*.'] },
        { job: 'Copy a paper', steps: ['Press *Copy a paper*.', 'Type what the paper says.', 'Press *Save this paper*.', 'Write the number on the paper.'], after: 'A paper with no number is not copied yet.' }
      ],
      wrong: [
        { oops: 'I typed something wrong', fix: ['Press the patient’s number, then *Correct the details*.'] },
        { oops: 'A vital sign is wrong', fix: ['Tell Base the patient’s number. They can correct it.'] },
        { oops: 'I pressed Patient left, but they are still here', fix: ['Press the patient under “Left or copied today”, then *Not gone: still here*.'] },
        { oops: 'It asks if it is the same person', fix: ['Ask the patient, then choose.', 'No time? Press *Save now, decide later*. Base decides.'] },
        { oops: 'I was moved to another station', fix: ['The page changes by itself. Tell the next Scribe who is still marked as here.', 'Papers of the old station: bring them to Base.'] },
        { oops: 'The page closed, or it asks to sign in', fix: ['You are not deployed as Scribe any more, or the day is over. Ask Base.'] }
      ],
      net: ['Everything here needs signal.', '*NOT SAVED: no signal.* What you typed stays in the form. Press the button again when the signal is back.', 'No signal for long? Write on paper, and copy it later.', 'Never close the page with something not saved: it is gone then.']
    },
    {
      tab: 'signin', name: 'Signing in',
      what: 'This page opens only for the volunteer who is deployed as Scribe now.',
      jobs: [
        { job: 'Sign in', steps: ['Ask Base to deploy you as Scribe at your station.', 'Press *Sign in with Google*.', 'Choose the email that you used when you registered.'], after: 'Your station shows by itself.' },
        { job: 'Stop', steps: ['Press *Sign out* at the bottom of the page.'], after: 'Nothing stays on your phone. The records are safe with the group.' }
      ],
      wrong: [
        { oops: 'It says that it opens only for a Scribe', fix: ['Ask Base: are you deployed as Scribe now?', 'Try the other email, if you have two.'] },
        { oops: 'The Google window doesn’t open', fix: ['Open this page in Safari or Chrome, not inside Messenger. Then try again.'] },
        { oops: 'It says No signal', fix: ['Use the papers. Press *Try again* later.'] }
      ],
      net: ['Signing in needs signal. Keep using the papers until it works.']
    }
  ]
};
