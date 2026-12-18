import unittest

from paging import page_count, paginate


class PagingTest(unittest.TestCase):
    def test_rejects_bad_page(self):
        with self.assertRaises(ValueError):
            paginate([1, 2, 3], 0, 2)

    def test_page_count_partial_last_page(self):
        self.assertEqual(page_count(25, 10), 3)

    def test_full_page_has_per_page_items(self):
        self.assertEqual(paginate(list(range(10)), 1, 5), [0, 1, 2, 3, 4])
        self.assertEqual(paginate(list(range(10)), 2, 5), [5, 6, 7, 8, 9])

    def test_exact_multiple_has_no_empty_page(self):
        self.assertEqual(page_count(20, 10), 2)

    def test_empty_has_zero_pages(self):
        self.assertEqual(page_count(0, 10), 0)


if __name__ == "__main__":
    unittest.main()
