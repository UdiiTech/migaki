import { post } from './http.js';

export class Anki {
  constructor(url) { this.url = url; }
  async call(action, params = {}) {
    const { json } = await post(this.url, { action, version: 6, params });
    if (!json) throw new Error('No answer from AnkiConnect');
    if (json.error) throw new Error(json.error);
    return json.result;
  }
  version() { return this.call('version'); }
  find(query) { return this.call('findNotes', { query }); }
  async info(ids) { return this.call('notesInfo', { notes: ids }); }
  cardsInfo(cards) { return this.call('cardsInfo', { cards }); }
  modelNames() { return this.call('modelNames'); }
  createDeck(deck) { return this.call('createDeck', { deck }); }
  addNote(note) { return this.call('addNote', { note }); }
  addTags(ids, tags) { return this.call('addTags', { notes: ids, tags }); }
  removeTags(ids, tags) { return this.call('removeTags', { notes: ids, tags }); }
  changeDeck(cards, deck) { return this.call('changeDeck', { cards, deck }); }
  suspend(cards) { return this.call('suspend', { cards }); }
  unsuspend(cards) { return this.call('unsuspend', { cards }); }
  deleteNotes(ids) { return this.call('deleteNotes', { notes: ids }); }
  storeMedia(filename, base64) { return this.call('storeMediaFile', { filename, data: base64 }); }

  /** Create the card type if missing; otherwise refresh its look so updates reach old cards too. */
  async ensureModel({ name, fields, css, templateName, front, back }) {
    const names = await this.modelNames();
    if (!names.includes(name)) {
      await this.call('createModel', {
        modelName: name, inOrderFields: fields, css, isCloze: false,
        cardTemplates: [{ Name: templateName, Front: front, Back: back }],
      });
    } else {
      await this.call('updateModelTemplates', { model: { name, templates: { [templateName]: { Front: front, Back: back } } } });
      await this.call('updateModelStyling', { model: { name, css } });
    }
  }
}
