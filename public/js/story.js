/**
 * Story — Realms of Etheryn
 * The storybook shown before a first hero is made. Each page pairs an
 * illustration from public/sprites/story/ (spritegen specs) with its text.
 */

const STORY_PAGES = [
    {
        art: 'accord', alt: 'A red dragon flies over moonlit mountains.',
        title: 'The Celestial Accord',
        text: [
            'Before anyone kept count of years, three peoples made a promise. The dragons would keep the skies. The spirits would keep the forests. Mortals would keep the roads between them.',
            'They called it the Celestial Accord, and for a thousand years no one in Etheryn needed a sword.',
        ],
    },
    {
        art: 'dawn', alt: 'A paladin in white armour raises a sword before the rising sun.',
        title: 'The Order of Dawn',
        text: [
            'Peace still needs watchmen. The Order of Dawn were paladins sworn to guard the Accord, and the brightest of them was Sephiron.',
            'He could hear the spirits speak, and they trusted him more than any other mortal.',
        ],
    },
    {
        art: 'voidstone', alt: 'A glowing purple stone lies among roots in a dark forest.',
        title: 'The Voidstone',
        text: [
            'One autumn the spirits of the Doomwood fell silent. Sephiron went alone to find out why.',
            'Under the roots of the oldest tree he found a black stone that hummed. It remembered a time before the Accord, and it wanted that time back.',
        ],
    },
    {
        art: 'fall', alt: 'A dark knight stands before a burning tower.',
        title: 'The Night of Ash',
        text: [
            'Sephiron came home in black armour. By morning the halls of the Order were burning and his brothers and sisters were gone.',
            'Those who saw his eyes said nothing of the old paladin was left in them.',
        ],
    },
    {
        art: 'goblin-king', alt: 'A huge goblin wearing a crown sits in the forest, flanked by two smaller goblins.',
        title: 'The Goblin King',
        text: [
            "The Voidstone's whispers spread through the forest, and the goblin tribes heard them first.",
            'The greediest of them crowned himself with rotten gold and now rules from the Deeper Forest. Every night his raiders creep closer to the last free town.',
        ],
    },
    {
        art: 'withdraw', alt: 'A dragon silhouette flies away above the clouds under a crescent moon.',
        title: 'The Silent Sky',
        text: [
            'The dragons felt the Accord break. They did not fight. They flew above the clouds and have not been seen since.',
            'The spirits hid in the old places. Only mortals are left on the road.',
        ],
    },
    {
        art: 'town', alt: 'A walled town with red roofs and lanterns at night, a guard at the gate.',
        title: 'Etheryn Town',
        text: [
            'One town still stands. Captain Seraphel gathers anyone who can hold a weapon.',
            'In the Market, Brom forges blades, Hilda stitches armour and Pip brews potions for those willing to walk into the woods.',
        ],
    },
    {
        art: 'hero', alt: 'A lone armoured hero on a hill looks toward a dark forest.',
        title: 'You Are What Remains',
        text: [
            'A hero answers the call not because they are unafraid, but because someone must.',
            "The Doomwood is waiting. Will you break the goblin horde, or will Sephiron's shadow swallow the last light?",
        ],
    },
];

/** Move by `step` pages, staying inside the book. */
function turnPage(index, step, count = STORY_PAGES.length) {
    return Math.min(count - 1, Math.max(0, index + step));
}

function isLastPage(index, count = STORY_PAGES.length) {
    return index === count - 1;
}

if (typeof module !== 'undefined') module.exports = { STORY_PAGES, turnPage, isLastPage };
