// The four weekly G2G showcase posts, as templates. The wording lives here and nowhere else: js/g2g.js fills the blanks,
// the page (g2g.html) shows the result, and ~/code/docs/showcase-picker/g2g-templates.md is a readable copy of this file.
//
// Blanks: {{name}} must be filled (an empty one shows as [NAME] and is listed under "Check before posting").
//         {{name?}} is optional: when empty it leaves out its own words, and the whole line if nothing else is on it.
// Source: "## " headings, "![description](address)" pictures, [text](address) links, "* " bullets (see js/richtext.js).
//
// The picture sits to the right of the second paragraph, 250 pixels wide ("{right}" after the picture, see js/richtext.js).
// `defaultImage` and `defaultAlt` go together: the description is for that picture. A different picture needs its own description.
//
// A title over 60 characters falls back to titleShort (no series hashtag) when the template has one.
//
// Written for search as well as for people (see the wikitree-copywriter skill, craft-and-seo.md):
//   * The title is 60 characters or fewer where the name allows, with the series name last so it reads like the old posts.
//   * The first sentence names the study, project, or cemetery. It does not explain what WikiTree is: the readers are G2G members.
//   * Headings say what the section is; links use descriptive words; the picture has a description (alt text).
//   * No numbers or claims the leader did not give: the profile count, start date, leaders, facts, and "about" line are optional blanks.
//     The facts (earliest birth year, common birthplaces, profile count for a place) can be looked up on WikiTree+ by the page,
//     and the leader checks them in editable boxes first.

const WT = 'https://www.wikitree.com';

/** Official accounts, used when a leader has no link to this week's post on a platform. */
export const SOCIAL = [
  { key: 'x', label: 'X/Twitter', account: 'https://x.com/WikiTreers' },
  { key: 'mastodon', label: 'Mastodon', account: 'https://genealysis.social/@wikitree' },
  { key: 'bluesky', label: 'BlueSky', account: 'https://bsky.app/profile/wikitree.bsky.social' },
  { key: 'facebook', label: 'Facebook', account: 'https://www.facebook.com/WikiTreeOfficial' },
  { key: 'linkedin', label: 'LinkedIn', account: 'https://www.linkedin.com/company/wikitree' },
  { key: 'instagram', label: 'Instagram', account: 'https://www.instagram.com/wikitreers/' },
  { key: 'threads', label: 'Threads', account: 'https://www.threads.com/@wikitreers' },
  { key: 'reddit', label: 'Reddit', account: 'https://www.reddit.com/r/wikitree/', onlyFor: ['ons'] },
  { key: 'youtube', label: 'YouTube', account: 'https://www.youtube.com/@WikiTreers' },
];

// Tags every showcase post has had (read from the live ONS, OPS, and cemetery posts). The name-specific tags are added after these.
const COMMON_TAGS = ['social_media', 'wikitree_love'];

export const SHOWCASES = {
  ons: {
    label: 'One Name Studies',
    day: 'Tuesday',
    series: 'OneNameTuesday',
    projectUrl: `${WT}/wiki/Project:One_Name_Study`,
    joinUrl: `${WT}/g2g/1518087`,
    defaultImage: 'AZPL-31.png',
    defaultAlt: 'word cloud of surnames in the shape of the WikiTree logo',
    tags: ['one_name_studies', ...COMMON_TAGS],
    title: '{{surname}} One Name Study Showcase: #OneNameTuesday',
    titleShort: '{{surname}} One Name Study Showcase',
    alt: 'Graphic for the {{surname}} One Name Study showcase',
    body: `## {{surname}} One Name Study Showcase
![{{imageAlt}}]({{imageUrl}}){right} The [{{surname}} Name Study]({{studyUrl}}) is this week's [One Name Study]({{projectUrl}}) showcase on WikiTree. {{startedSentence?}}
{{leaderLine?}}
{{aboutLine?}}
{{profilesSentence}}
{{factsSentence?}}
Are you researching {{surname}} family history? Visit the [study page]({{studyUrl}}) to see how you can help.
## Join the conversation
Share about your own One Name Study with [#OneNameTuesday](https://twitter.com/hashtag/OneNameTuesday) on {{socialList}}.
## Start a One Name Study
Would you like to start a [One Name Study]({{projectUrl}})? Answer the [project join post]({{joinUrl}})!`,
  },

  ops: {
    label: 'One Place Studies',
    day: 'Wednesday',
    series: 'OnePlaceWednesday',
    projectUrl: `${WT}/wiki/Project:One_Place_Studies`,
    joinUrl: `${WT}/g2g/1686589`,
    defaultImage: 'FIFW-49.png',
    defaultAlt: 'A map with a location pin, on a gold circle',
    tags: ['one_place_studies', ...COMMON_TAGS],
    title: '{{place}} One Place Study Showcase: #OnePlaceWednesday',
    titleShort: '{{place}} One Place Study Showcase',
    alt: 'Graphic for the {{place}} One Place Study showcase',
    body: `## {{place}} One Place Study Showcase
![{{imageAlt}}]({{imageUrl}}){right} The [{{place}} One Place Study]({{studyUrl}}) is this week's [One Place Studies]({{projectUrl}}) showcase on WikiTree. {{startedSentence?}}
{{leaderLine?}}
{{aboutLine?}}
{{placeFacts?}}
{{surnamesLine?}}
Explore the lives and stories of the people of {{place}} through collaborative genealogy research. Visit the [study page]({{studyUrl}}) to see how you can help.
## Join the conversation
Share about your own place with [#OnePlaceWednesday](https://twitter.com/hashtag/OnePlaceWednesday) on {{socialList}}.
## Start a One Place Study
Would you like to begin a [study of a building, street, cemetery, or town]({{projectUrl}})? Answer the [project join post]({{joinUrl}})!`,
  },

  projects: {
    label: 'Projects',
    day: 'Thursday',
    series: 'ProjectShowcase',
    projectUrl: `${WT}/wiki/Help:Projects`,
    joinUrl: '',
    defaultImage: '',
    tags: ['projects', ...COMMON_TAGS],
    title: 'Project Showcase: {{display}}',
    alt: '{{display}} Project image',
    body: `## Project Showcase: {{display}}
![{{imageAlt}}]({{imageUrl}}){right} The [{{display}} Project]({{studyUrl}}) is this week's Project Showcase on WikiTree.
Taking part in a project is one of the best ways to get more from WikiTree. You work alongside members who know the place, the records, or the topic, so you can ask questions, share what you find, and solve problems together instead of on your own. A project gives your research a shared goal and connects you with members who care about the same ancestors and stories you do.
{{aboutLine?}}
Would you like to help? Visit the [{{display}} Project page]({{studyUrl}}) to see how to join. {{joinLine?}}
## Join the conversation
Follow the Project Showcase on {{socialList}}.
## Find more projects
Projects bring members together around a place, a topic, or a task. Browse every project on the [WikiTree Projects page]({{projectUrl}}).`,
  },

  cemeteries: {
    label: 'Cemeteries',
    day: 'Friday',
    series: 'Cemeteries',
    projectUrl: `${WT}/wiki/Project:Cemeterist`,
    joinUrl: `${WT}/g2g/1966915`,
    defaultImage: 'FIFW-35.png',
    defaultAlt: 'A dark granite headstone with a vase of yellow flowers on each side, on a gold circle',
    tags: ['cemeteries', ...COMMON_TAGS],
    title: 'Cemetery Showcase: {{name}}',
    alt: "Cemeterist Project graphic for this week's Cemetery Showcase",
    body: `## Cemetery Showcase: {{name}}
![{{imageAlt}}]({{imageUrl}}){right} This week's Cemetery Showcase features the [{{name}}]({{studyUrl}}) category on WikiTree. The category is part of the work of the [Cemeterist Project]({{projectUrl}}), which documents the final resting places of our ancestors.
{{spaceLine?}}
{{aboutLine?}}
{{profilesSentence}} {{surnamesLine?}} Are you related or connected to anyone buried here? Browse the [category]({{studyUrl}}) to see who you might find.
## Join the conversation
Share your cemetery finds with [#Cemeteries](https://twitter.com/hashtag/Cemeteries) on {{socialList}}.
## Help document more cemeteries
Are you interested in helping document the final resting places of our ancestors? Join the [Cemeterist Project]({{projectUrl}}) and answer the [project welcome post]({{joinUrl}})!`,
  },
};
