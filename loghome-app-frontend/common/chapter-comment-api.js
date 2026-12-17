import axios from 'axios';

export async function fetchArticleCommentAmounts(baseUrl, novelId) {
	const { data } = await axios.get(`${baseUrl}/community/novel_articles_comment_amounts`, {
		params: { id: novelId },
	});
	if (!Array.isArray(data)) throw new Error('Invalid chapter comment counts');
	const amounts = {};
	for (const { article_id, amount } of data) amounts[article_id] = Number(amount) || 0;
	return amounts;
}
