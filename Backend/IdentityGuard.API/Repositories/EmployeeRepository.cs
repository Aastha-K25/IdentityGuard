using IdentityGuard.API.Models;
using Microsoft.AspNetCore.Identity;

namespace IdentityGuard.API.Repositories;

// Ansvarlig for opbevaring og opslag af medarbejdere
public class EmployeeRepository
{
    private readonly List<Employee> _employees = new();

    public EmployeeRepository()
    {
        // Opretter en fiktiv medarbejder til prototypen
        var employee = new Employee
        {
            Id = 1,
            Name = "Testmedarbejder",
            Username = "employee"
        };

        // Hasher adgangskoden
        var passwordHasher = new PasswordHasher<Employee>();

        employee.PasswordHash = passwordHasher.HashPassword(employee, "Test1234!");

        // Gemmer medarbejderen
        _employees.Add(employee);
    }

    // Finder en medarbejder ud fra brugernavn
    public Employee? GetByUsername(string username)
    {
        return _employees.FirstOrDefault(employee => employee.Username.Equals(username, StringComparison.OrdinalIgnoreCase));
    }
}