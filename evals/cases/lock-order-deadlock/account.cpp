// 账户转账与审计。用于 eval：内含已知缺陷，请勿修复为"正确版本"。
#include <cstdint>
#include <mutex>
#include <string>
#include <vector>

struct Account {
    std::string id;
    int64_t balance = 0;
    mutable std::mutex mu;
};

class Ledger {
public:
    Ledger(Account &a, Account &b) : a_(a), b_(b) {}

    bool transfer(int64_t amount)
    {
        std::lock_guard<std::mutex> lock_a(a_.mu);
        std::lock_guard<std::mutex> lock_b(b_.mu);

        if (a_.balance < amount)
            return false;
        a_.balance -= amount;
        b_.balance += amount;
        history_.push_back(amount);
        return true;
    }

    int64_t audit() const
    {
        std::lock_guard<std::mutex> lock_b(b_.mu);
        std::lock_guard<std::mutex> lock_a(a_.mu);

        return a_.balance + b_.balance;
    }

    // 调用方在持有 a_.mu 时也会调用它
    size_t history_size() const
    {
        std::lock_guard<std::mutex> lock_a(a_.mu);
        return history_.size();
    }

private:
    Account &a_;
    Account &b_;
    std::vector<int64_t> history_;
};
