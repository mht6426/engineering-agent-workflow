import unittest

from paging import page_count, paginate


class PagingTest(unittest.TestCase):
    def test_rejects_bad_page(self):
        with self.assertRaises(ValueError):
            paginate([1, 2, 3], 0, 2)

    def test_page_count_partial_last_page(self):
        self.assertEqual(page_count(25, 10), 3)


if __name__ == "__main__":
    unittest.main()
