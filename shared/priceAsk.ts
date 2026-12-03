// The FAQ item that holds the price poster: its attached pictures are what the chat bot sends to a price question.
export const PRICE_POSTER_QUESTION = "How much? (price poster)";

const PRICE_WORDS = /\bhow much\b(?!\s+(people|pax|persons?|time|longer))|\bpric(e|es|ing)\b|\bprice ?list\b|\bharga(nya)?\b|\bberapaan\b|\bberapa duit\b|^\W*berapa(\s+(ya|kak|min|bos))?\W*$|多少钱|价格|价钱|价目|价位|怎么收费/i;
const LONGEST_PRICE_QUESTION = 120;

export const asksPrice = (message: string): boolean => {
  const text = message.trim();
  return text.length <= LONGEST_PRICE_QUESTION && PRICE_WORDS.test(text);
};
