/*
 * guide.js: the words of the button "How this works" in Logistics. Only words: correct them here, no other file changes.
 *  - Every text stands between two ' signs. Write ’ inside a text, not '. Every text ends with a comma after the second '.
 *  - *Save* with a star on both sides = a button or another word that is on the screen. It must be written exactly as on the screen: checks/guides.py looks for it.
 *  - parts: one for each tab, tab = the short name of the tab in the code. what = one sentence. know = good to know. jobs = the steps, in order.
 *    after = what happens then. wrong = what can go wrong, and how to put it right. net = what needs internet.
 *  - only: 'base' = only on the Base laptop and the full dashboard. only: 'web' = only on the Logistics page of the website.
 */
export const GUIDE = {
  title: 'Kits, supplies and tools: where everything is, and what was used.',
  parts: [
    {
      tab: 'kits', name: 'Kits',
      what: 'Here you send out the bags, take them back, and see which one is not full.',
      know: [
        'What is used at a station is not seen here while the kit is out.',
        'The count tells what was used. No count, no used supplies. So count every kit that comes back.',
        'Never type a patient’s name in Logistics.'
      ],
      jobs: [
        { job: 'Send a kit out', only: 'base', steps: ['Press *Send a kit*.', 'Choose the kit. *Not full* means that something is missing in it.', 'Under *To*, choose the place.', 'Type who has it, and choose the name from the list. You can leave this empty.', 'Press *It is going out*.'], after: 'The kit shows where it is, and it is on the list *Away*.' },
        { job: 'Send a kit out', only: 'web', steps: ['This is done on the Base laptop: *Logistics*, at the top of the duty map. Only its map knows which places are active.', 'Ask Base to do it.'] },
        { job: 'A kit came back: count it, then fill it', steps: ['Press *A kit came back*, and choose the kit if it asks. It is saved at once.', 'Open the bag. Type how many of each thing are left. Nothing is missing? Press *Everything is as expected*.', 'Tick the things with a code that are really there.', 'Press *Next*. Read the list: it says what was used and what is missing.', 'Press *Yes, save*.', 'Something is missing? The page now says what to take, and from which container. Put it in the bag and press *Put in the kit*.'], after: ['Consumables and expendables that are gone count as used, on the duty day the kit went out. So a kit of the 7th may be counted on the 8th.', 'Tools and equipment that are gone count as missing.'] },
        { job: 'No time to count now', steps: ['Press *A kit came back*, then *Cancel* in the count.', 'The kit gets the red mark *Count it*.', 'Later: open the kit and press *Count it*.', 'Don’t fill or send the bag before it is counted. If it has to go out anyway, the next count gives one number for all the days together.'] },
        { job: 'Fill a kit', steps: ['Press the kit.', 'Press *Fill the kit*. It says what to take, and from where.', 'Did you put in less? Change the number.', 'Press *Put in the kit*.'], after: 'The numbers in the stockpile go down. This is not counted as used: the things are only in the bag now.' },
        { job: 'Change what belongs in a kit', steps: ['Press the kit.', 'Press *Change the slots* (or *Add slots*).', 'Type how many of each thing belong in it when it is full. An empty box means: not in this kit.', 'Press *Save*.'] },
        { job: 'Make a new kit', steps: ['Open the tab *Set up*, then *Kits*.', 'Press *New kit*.', 'Give it a name and the color of the bag, then press *Save*.', 'Type what belongs in it.'] }
      ],
      wrong: [
        { oops: 'I typed a wrong number in the count', fix: ['Open *History*, find the count, press *Undo*, then *Really undo?*. Then count again.', 'Did you fill the kit after that count? Undo the filling first, then the count.'] },
        { oops: 'I sent the wrong kit, or to the wrong place', only: 'base', fix: ['Wrong place: open the kit and press *Goes to another place*.', 'Wrong kit: open *History* and press *Undo* beside it.'] },
        { oops: 'The place can’t be chosen', only: 'base', fix: ['It is Inactive. Set the place Active on the duty map, then try again.'] },
        { oops: 'Something was taken from a bag, and nobody wrote it down', fix: ['Count the kit. The count finds it.'] }
      ],
      net: ['Everything here needs internet, also the count.', 'No internet? Write it on paper. The page says *NOT saved: no internet.* and keeps what you typed: press *Save* again when the internet is back. Closing the form or the page loses it.']
    },
    {
      tab: 'stock', name: 'Stockpile',
      what: 'Here is everything that is stored at Base, how much is left, and in which container it is.',
      know: [
        '*Low* = the number you chose as a warning is reached.',
        '*Count again* = more was taken out than was written in. Count its container.',
        '*Not put away yet* = it is here, but in no container.'
      ],
      jobs: [
        { job: 'New supplies arrived', steps: ['Press *New supplies arrived*.', 'Type how many came in, beside each item.', 'Not on the list? Press *It is something new*.', 'Under *Where did you put it?*, choose the container.', 'Press *Save*.'], after: ['The numbers go up.', 'Things with a code each get a new code. Write it on them.'] },
        { job: 'Add a new item', steps: ['Press *New item*.', 'Choose what kind of thing it is.', 'Type the name with the size, for example Gauze 4x4. A tool needs a picture too.', 'Type how many there are, and choose the container.', 'Read the last page, then press *Save*.'] },
        { job: 'Count a container', steps: ['Press *By container*, then the container.', 'Press *Count*.', 'Type what is really there. An empty box means not counted: it stays as it is.', 'Press *Next*, and read what will change.', 'Press *Yes, save*.'], after: ['Is there less than expected? The page asks why: *Used*, *Count adjustment* or *Lost*. Only *Used* goes into the supplies used of the daily report.', 'Fewer tools count as missing.'] },
        { job: 'Move something, or give it out', steps: ['Press the item. You see every place where it is.', 'Press *Move or take out* beside the right place.', 'Type how many.', 'Under *Where does it go?*, choose the place.', 'Press *Save*.'], after: 'Used, thrown away or lost? Choose that in the same list, under *It is not here any more*.' },
        { job: 'Put things away', steps: ['Press *By container*, then *Not put away yet*.', 'Press *Put away*.', 'Type how many, choose the container, then press *Save*.'] },
        { job: 'A tool is damaged, dirty or being repaired', steps: ['Press the item, then its code.', 'Press *Change its condition*, choose the condition, then press *Save*.'], after: 'It is not offered any more when a kit is filled, until it is *Good* again.' }
      ],
      wrong: [
        { oops: 'I typed a wrong number for new supplies', fix: ['Open *History*, press *Undo* beside it, then *Really undo?*. Type it again.', 'No *Undo* there? It made new codes. Press the item, press the code that is too many, then *Move or give out*, and choose *Thrown away or given away*.'] },
        { oops: 'The page asks: Is this another delivery?', fix: ['Someone typed the same thing a short time ago.', 'It is the same delivery: press *Cancel*.', 'It is really another one: press *Yes, another delivery*.'] },
        { oops: 'It says there are only a few there, but I see more', fix: ['The number in the app is wrong. Count that container first, then try again.'] },
        { oops: 'I can’t find an item', fix: ['Press *By category*, then type a part of the name in *Find an item*.'] }
      ],
      net: ['Everything here needs internet, also the pictures.', 'No internet? Write it on paper, and type it later.']
    },
    {
      tab: 'away', name: 'Away',
      what: 'Here is everything that is out now, with who has it and since when, and what is missing.',
      know: ['The number on the tab says how many are out.', '*timed out already* beside a name = that person went home. Ask them for it.'],
      jobs: [
        { job: 'A kit came back', steps: ['Press *Came back* beside the kit.', 'Count what is left. The page opens the count by itself.'], after: 'The count says what was used. Then fill the kit.' },
        { job: 'A tool with a code came back', steps: ['Press *Came back* beside it.', 'Choose its condition, and where you put it.', 'Press *Save*.'] },
        { job: 'Loose things came back, without a kit', steps: ['Press *Came back* beside the place.', 'Type how many of each came back. Type 0 if nothing came back.', 'Choose where you put it, then press *Save*.'], after: 'The rest counts as used, or as missing if it is a tool.' },
        { job: 'Something missing was found', steps: ['Look under *Missing or lost*.', 'Press *Found*.'], after: 'It goes back to the container where it was before.' }
      ],
      wrong: [
        { oops: 'I pressed Came back by mistake', fix: ['For a kit: press *Cancel* in the count, open *History*, and press *Undo* beside “came back to Base”.', 'For other things: open *History* and press *Undo* beside it.'] },
        { oops: 'It is here, but the list says it is away', fix: ['Nobody pressed *Came back*. Press it now, and count.'] }
      ],
      net: ['Everything here needs internet. What another device saves shows here after a few seconds.']
    },
    {
      tab: 'past', name: 'History',
      what: 'Here is every movement and every count, with the time and who saved it, and the totals of each day.',
      know: [
        '*Used* comes from the counts. A kit that nobody counted is not in it.',
        'Nothing is ever deleted here. What was undone stays, with a line through it.'
      ],
      jobs: [
        { job: 'See what was used on a day', steps: ['Find the day.', 'Read the box under the date: *Used*, *Missing*, *Came in*.', 'Older days: press *Show older days*.'], after: 'What a kit used is under the day the kit went out, not the day it was counted. The daily report gets the same numbers when Logistics is ON. The officer can change them there.' },
        { job: 'Undo a mistake', steps: ['Find the line.', 'Press *Undo*.', 'Press *Really undo?*.', 'Do it again in the right way.'], after: 'The numbers go back, as if it never happened.' }
      ],
      wrong: [
        { oops: 'There is no Undo beside it', fix: ['It is a change of a list, for example a new item or another name. Change it under *Set up*.', 'Or it is an Undo. Do the same thing again instead.'] },
        { oops: 'I undid the wrong line', fix: ['An Undo can’t be undone. Save that movement or count again.'] },
        { oops: 'After an Undo, something says Count again', fix: ['The thing was already moved further. Count the container that says it.'] }
      ],
      net: ['Undo needs internet. What is on the screen can still be read when the signal goes.']
    },
    {
      tab: 'setup', name: 'Set up',
      what: 'Here you make and change the lists: containers, items, kits and categories.',
      know: ['Do this before the first duty day.', 'Press a line to open it, and press it again to close it.'],
      jobs: [
        { job: 'Start from zero, in this order', steps: ['Open *The first time, in this order*.', 'Press *New container* for each box, drawer or big bag. Write the same name on it.', 'Press *New item* for each thing.', 'Press *Start counting*, one container at a time.', 'Press *New kit*, and say what belongs in it.', 'Open *Kits* and fill each one.'], after: 'Each step says *Done* when it is ready.' },
        { job: 'Change a name, a picture or a warning', steps: ['Open *Items*, *Kits*, *Containers* or *Categories*.', 'Press *Change* beside it.', 'Change it, then press *Save*.'], after: 'It changes everywhere, also in the History.' },
        { job: 'Get a warning when something runs low', steps: ['Open *Items*, then press *Change* beside the item.', 'Under *Warn when it runs low?*, choose a number.', 'Press *Save*.'] },
        { job: 'Delete something', steps: ['Press *Delete* beside it.', 'Read what happens to the things in it.', 'Press *Delete for good*.'], after: 'What was in a kit or container goes back to the stockpile, not put away yet. An item goes from everywhere.' }
      ],
      wrong: [
        { oops: 'I deleted something by mistake', fix: ['It can’t come back. Make it again, then count.', 'A backup may still have it. Ask an Admin.'] },
        { oops: 'It says: There is already one with this name', fix: ['Use the one that is there, or add the size or a number to the name.'] },
        { oops: 'It says that a picture is needed', fix: ['Every tool needs a picture. Press *Use the camera*, or choose a photo.'] }
      ],
      net: ['Everything here needs internet.']
    }
  ]
};
